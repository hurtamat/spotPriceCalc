import numpy as np
from fastapi import APIRouter, HTTPException

from wire import PricePoint, WireModel

router = APIRouter(tags=["price-zones"])

# Cut-off share: the cheapest ALPHA of the window's prices sit below the lower threshold, the most
# expensive ALPHA above the upper one. The caller (SpotPriceService.ClassifyDayAsync) chooses the
# window: the delivery day plus the day before it, so the thresholds follow the current price level
# and a whole day rarely ends up one colour.
ALPHA = 0.3


class PriceZonesResponse(WireModel):
    # Threshold prices in EUR/MWh: below lower = cheap, above upper = expensive.
    lower_quantile: float
    upper_quantile: float


@router.post("/price-zones", response_model=PriceZonesResponse)
def price_zones(prices: list[PricePoint]) -> PriceZonesResponse:
    if not prices:
        raise HTTPException(status_code=422, detail="prices must not be empty")

    # Plain quantiles of the window's prices: no moving average, so no lag after the price level
    # jumps. Every slot (hourly or 15-minute) counts once; their order does not matter.
    values = np.array([p.eur_per_mwh for p in prices], dtype=float)

    return PriceZonesResponse(
        lower_quantile=round(float(np.quantile(values, ALPHA)), 2),
        upper_quantile=round(float(np.quantile(values, 1 - ALPHA)), 2),
    )
