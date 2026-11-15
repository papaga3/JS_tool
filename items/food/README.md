# Food

Food the hero carries for travel on the world map (user, 2026-11-15). Sold in its own **Food** tab of the
shop. Every `*.json` file here is loaded at startup through `ItemSource`; each entry needs a unique `key`.

**1 day on the world map uses 1 day of food** (none in a town or at an inn). Out of food, the hero takes
**1d6 hunger damage per day** in the wilderness (SH damage table). Foraging, hunting and fishing add food.
Rules: `src/rules/food.ts`.

## Fields

| Field | Required | What |
|---|---|---|
| `key` | yes | Unique id (snake_case). `food_ration` is the food that foraging, hunting and fishing give. |
| `name` | yes | Shown to the player. |
| `cost` | yes | Cost in **cp** (`food_ration`: 2 sp = 20 cp). |
| `weight` | yes | Weight in lb per item (`food_ration`: 3 lb). Counts toward carrying capacity. |
| `days` | no | Days of food one item gives. Default 1. |
