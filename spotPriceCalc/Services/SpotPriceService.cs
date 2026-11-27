using Microsoft.Extensions.Caching.Memory;
using spotPriceCalc.Domain;
using spotPriceCalc.Dtos;
using spotPriceCalc.Dtos.PriceZones;
using spotPriceCalc.Infrastructure.ExternalClients;
using spotPriceCalc.Infrastructure.ExternalClients.Entsoe;
using spotPriceCalc.Services.Zones;
using spotPriceCalc.Infrastructure.Persistence.Repositories;

namespace spotPriceCalc.Services;

public class SpotPriceService : ISpotPriceService
{
    private readonly ISpotPriceProvider _provider;
    private readonly IPriceZoneProvider _priceZoneProvider;
    private readonly ISpotPriceRepository _repository;
    private readonly IBiddingZoneCatalog _zones;
    private readonly IMemoryCache _cache;
    private readonly ILogger<SpotPriceService> _logger;

    // Throttle the sequential ENTSO-E calls so we don't trip their rate limits / gateway timeouts.
    private static readonly TimeSpan RequestDelay = TimeSpan.FromMilliseconds(100);

    // Cut-offs come from the delivery day plus the day before it: the 0.3 / 0.7 quantiles of those two
    // market days' prices (calc-service /price-zones). Short enough that the colours follow a change in
    // the price level within a day; a week-long window left whole days one colour after a jump.
    private const int QuantileWindowDays = 2;
    private const int MinQuantileSamples = 12;

    public SpotPriceService(
        ISpotPriceProvider provider,
        IPriceZoneProvider priceZoneProvider,
        ISpotPriceRepository repository,
        IBiddingZoneCatalog zones,
        IMemoryCache cache,
        ILogger<SpotPriceService> logger)
    {
        _provider = provider;
        _priceZoneProvider = priceZoneProvider;
        _repository = repository;
        _zones = zones;
        _cache = cache;
        _logger = logger;
    }

    #region Reads

    // Day range: translate each DateOnly to its UTC market-day window and query.
    public Task<ZoneSpotPrices> GetPricesAsync(int biddingZoneId, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var fromUtc = MarketDay.WindowUtc(from).FromUtc;
        var toUtc = MarketDay.WindowUtc(to).ToUtcExclusive;
        return _repository.GetAsync(biddingZoneId, fromUtc, toUtc, ct);
    }

    // Query by instant: resolve to the market day containing it and reuse the day-range bounds above.
    public Task<ZoneSpotPrices> GetPricesAsync(int biddingZoneId, DateTime instant, CancellationToken ct)
    {
        var day = MarketDay.ContainingDay(instant);
        return GetPricesAsync(biddingZoneId, day, day, ct);
    }

    // Prices only change on populate, which evicts the day, so a cached range never goes stale.
    // An empty day isn't cached, so it picks up the first zone that lands.
    public async Task<PriceRange?> GetDayRangeAsync(DateOnly date, CancellationToken ct)
    {
        if (_cache.TryGetValue(RangeCacheKey(date), out PriceRange? cached))
            return cached;

        var (fromUtc, toUtc) = MarketDay.WindowUtc(date);
        var range = await _repository.GetRangeAsync(fromUtc, toUtc, ct);
        if (range is not null)
            _cache.Set(RangeCacheKey(date), range);

        return range;
    }

    private static string RangeCacheKey(DateOnly date) => $"price-range:{date:yyyy-MM-dd}";

    #endregion

    #region Populate: fetch, store, classify

    // One pass over every zone; the only place that hits ENTSO-E
    public async Task<PopulateResult> PopulateAsync(DateOnly date, CancellationToken ct)
    {
        var zones = _zones.All;
        int succeeded = 0, skipped = 0, declined = 0, pointsSaved = 0;
        var failures = new List<string>();

        foreach (var zone in zones)
        {
            try
            {
                var saved = await PopulateZoneAsync(zone, date, ct);
                if (saved is null) skipped++;
                else (succeeded, pointsSaved) = (succeeded + 1, pointsSaved + saved.Value);
            }
            catch (EntsoeAcknowledgementException ex)
            {
                declined++;
                _logger.LogInformation("No data at ENTSO-E for {Zone} on {Date}: {Reason}",
                    zone.Name, date, ex.Message);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Populate failed for {Zone} ({Code}) on {Date}", zone.Name, zone.Code, date);
                failures.Add($"{zone.Name} ({zone.Code}): {ex.Message}");
            }

            await Task.Delay(RequestDelay, ct);
        }

        if (pointsSaved > 0)
            _cache.Remove(RangeCacheKey(date));

        _logger.Log(failures.Count == 0 ? LogLevel.Information : LogLevel.Error,
            "Populate {Date}: {Succeeded} fetched, {Skipped} skipped, {Declined} no-data, {Failed} failed, {Points} points",
            date, succeeded, skipped, declined, failures.Count, pointsSaved);

        return new PopulateResult(date, zones.Count, succeeded, skipped, failures.Count, declined, pointsSaved, failures);
    }

    // Fetches, stores and classifies one zone's market day. Returns points saved, or null if already present.
    private async Task<int?> PopulateZoneAsync(BiddingZone zone, DateOnly date, CancellationToken ct)
    {
        var (fromUtc, toUtc) = MarketDay.WindowUtc(date);
        if (await _repository.HasDayAsync(zone.Id, fromUtc, toUtc, ct))
        {
            _logger.LogInformation("Skipped {Zone} for {Date}: already populated", zone.Name, date);
            return null;
        }

        var prices = await _provider.GetSpotPricesAsync(zone, date, date, ct);
        await _repository.SaveAsync(prices, ct);
        await ClassifyDayAsync(zone, date, ct);

        _logger.LogInformation("Populated {Zone} for {Date}: {Points} points", zone.Name, date, prices.Points.Count);
        return prices.Points.Count;
    }

    // Stamps Green/Yellow/Red on the day's slots using cut-offs from the trailing QuantileWindowDays
    // (the day itself and the day before).
    private async Task ClassifyDayAsync(BiddingZone zone, DateOnly date, CancellationToken ct)
    {
        var (dayFromUtc, dayToUtc) = MarketDay.WindowUtc(date);
        var windowFromUtc = MarketDay.WindowUtc(date.AddDays(-(QuantileWindowDays - 1))).FromUtc;

        var window = await _repository.GetAsync(zone.Id, windowFromUtc, dayToUtc, ct);
        if (window.Points.Count < MinQuantileSamples)
        {
            _logger.LogInformation("Skipped quantiles for {Zone} on {Date}: only {Count} sample(s)",
                zone.Name, date, window.Points.Count);
            return;
        }

        var prices = window.Points.Select(PricePointDto.From).ToList();
        var zones = await _priceZoneProvider.GetPriceZonesAsync(prices, ct);
        await _repository.SetQuantilesAsync(
            zone.Id, dayFromUtc, dayToUtc, zones.LowerQuantile, zones.UpperQuantile, ct);
    }

    #endregion

    #region History backfill

    // Backfills a date range in one ENTSO-E call per zone. No quantiles, not retried.
    public async Task BackfillHistoryAsync(DateOnly from, DateOnly to, CancellationToken ct)
    {
        var zones = _zones.All;
        int succeeded = 0, skipped = 0, pointsSaved = 0, failed = 0;

        foreach (var zone in zones)
        {
            try
            {
                if (await HasEveryDayAsync(zone.Id, from, to, ct))
                {
                    skipped++;
                    continue;
                }

                var prices = await _provider.GetSpotPricesAsync(zone, from, to, ct);
                await _repository.SaveAsync(prices, ct);
                succeeded++;
                pointsSaved += prices.Points.Count;
            }
            catch (EntsoeAcknowledgementException ex)
            {
                failed++;
                _logger.LogInformation("No history at ENTSO-E for {Zone} {From}..{To}: {Reason}",
                    zone.Name, from, to, ex.Message);
            }
            catch (Exception ex)
            {
                failed++;
                _logger.LogWarning(ex, "History backfill failed for {Zone} ({Code}) {From}..{To}",
                    zone.Name, zone.Code, from, to);
            }

            await Task.Delay(RequestDelay, ct);
        }

        _logger.LogInformation(
            "History backfill {From}..{To}: {Succeeded} fetched, {Skipped} already stored, {Failed} failed, {Points} points",
            from, to, succeeded, skipped, failed, pointsSaved);
    }

    private async Task<bool> HasEveryDayAsync(int zoneId, DateOnly from, DateOnly to, CancellationToken ct)
    {
        for (var day = from; day <= to; day = day.AddDays(1))
        {
            var (fromUtc, toUtc) = MarketDay.WindowUtc(day);
            if (!await _repository.HasDayAsync(zoneId, fromUtc, toUtc, ct))
                return false;
        }

        return true;
    }

    #endregion
}
