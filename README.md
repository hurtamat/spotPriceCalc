[![Release][release-shield]][release]
[![CI][ci-shield]][ci]
[![License][license-shield]][license]
[![Maintainer][maintainer-shield]][maintainer]

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.png">
  <img src="docs/logo.png" alt="SpotSteer" width="300">
</picture>

**Runs household appliances in the cheapest hours of the day-ahead electricity market.**<br>
Keep your supplier, keep your devices. SpotSteer is the part that decides when they switch on.

[spotsteer.eu](https://spotsteer.eu) · [Home Assistant integration](https://github.com/hurtamat/spotprice-ha)

<img src="docs/price-curve.png" alt="Zone map and today's price curve" width="640">

## What it does

- **Day-ahead prices for European bidding zones** from ENTSO-E, fetched every afternoon and
  shown on an interactive map in each zone's own local time.
- **Every 15-minute slot classified** as cheap, average or expensive against its own zone's last two
  days: the 0.3 / 0.7 quantiles of the delivery day and the day before, so the colours follow a jump
  in the price level within a day and an expensive week still has cheap hours.
- **A scheduling API.** Ask for "4 hours of power, finished by 06:00" and get the cheapest blocks
  back, either as one continuous run or split. The plan is committed once, never re-optimised
  mid-day, so a device never runs longer than asked.
- **Shelly.** A web wizard asks three questions and generates a device script with the answers
  built in, which then runs the plan on the plug itself.
- **Home Assistant.** A custom integration in its own repository,
  [spotprice-ha](https://github.com/hurtamat/spotprice-ha), installed through HACS and set up
  entirely in the UI.

<img src="docs/shelly-app.png" alt="The Shelly script's settings as sliders in the Shelly app" width="560">

## Architecture

```mermaid
flowchart LR
    ENTSOE[ENTSO-E<br>day-ahead prices] --> API
    subgraph Azure Container Apps
        API[ASP.NET Core API<br>scheduler, REST] <--> CALC[FastAPI<br>price classification]
        API <--> DB[(PostgreSQL)]
        WEB[React SPA<br>nginx]
    end
    WEB --> API
    SHELLY[Shelly device] --> API
    HA[Home Assistant] --> API
```

| Component | Stack | Responsibility |
| --- | --- | --- |
| `spotPriceCalc/` | C#, ASP.NET Core, EF Core, Npgsql | REST API, daily ENTSO-E ingestion, scheduling, rate limiting |
| `calc-service/` | Python, FastAPI, pandas, NumPy | Cheap / expensive cut-offs: 0.3 / 0.7 quantiles of the last two days' prices |
| `frontend/` | React, TypeScript, Vite, MUI X Charts | Zone map, price chart, Shelly setup wizard, guides |
| `scripts/shelly/` | Shelly mJS | On-device scheduler, minified to fit about 8 KB of script heap |
| `infra/` | Terraform, GitHub Actions | Azure resources, OIDC deploys with no stored credentials |

The backend decides and the clients only act: both integrations send the same device-agnostic job
and receive a plan shaped for what they can hold.

## Running locally

```bash
cp .env.example .env        # add your ENTSO-E token
docker compose up --build
```

Frontend on `localhost:3000`, API on `:8080`, calc-service on `:8000`, Postgres on `:5433`. The API
fills its database on startup, so the chart has data after the first run.

Deployment to Azure with Terraform and GitHub Actions is described in [DEPLOYMENT.md](DEPLOYMENT.md).

## License

[MIT](LICENSE). Price data from the [ENTSO-E Transparency Platform](https://transparency.entsoe.eu).

[release-shield]: https://img.shields.io/github/v/release/hurtamat/spotPriceCalc?style=for-the-badge
[release]: https://github.com/hurtamat/spotPriceCalc/releases
[ci-shield]: https://img.shields.io/github/actions/workflow/status/hurtamat/spotPriceCalc/ci.yml?branch=main&style=for-the-badge&label=CI
[ci]: https://github.com/hurtamat/spotPriceCalc/actions/workflows/ci.yml
[license-shield]: https://img.shields.io/github/license/hurtamat/spotPriceCalc?style=for-the-badge
[license]: LICENSE
[maintainer-shield]: https://img.shields.io/badge/maintainer-Matej_Hurta-1B7EA6?style=for-the-badge
[maintainer]: https://github.com/hurtamat
