# Phase 11 — Match analytics

Open [Krikbuzz Live](http://127.0.0.1:4380/) and choose **Analytics**. The same tab works in **Last result**. The practice room waits for a delivery before showing statistics.

## Explore a match

1. Select India or Australia. Australia becomes available when the chase starts.
2. Choose **Total** for cumulative runs or **By over** for grouped over totals. The solid line represents India, the dashed line represents Australia and crosses mark wickets. The chart always shows all available deliveries for comparison.
3. Click the chart or use the delivery slider and arrow buttons to inspect the selected innings. The slider includes every delivery, even when several share the same legal ball count. The score strip, momentum, partnerships, scoring mix and player tables use the selected checkpoint. The live scoreboard continues independently.
4. Choose **Go to latest** to resume live updates or **Final** to return to the end of an archived match. The next match cycle starts with a fresh selection.
5. Expand the tables under each chart for exact figures. Batting and bowling leaders include strike rate, economy, wickets and dots. A dash means that the calculation has no denominator.

## Reading the numbers

- Cumulative runs include extras. Wides and no-balls add runs without advancing the legal ball count. Over bars include partial overs.
- Momentum compares runs from the latest six legal balls with the six before them. Extras between legal balls are included. A comparison appears only after 12 legal balls. A dot is a legal delivery with zero total runs.
- Each partnership includes the wicket delivery and ends when the wicket falls. The colored segments separate the two batters and extras. Each bar is scaled against the largest stand up to the checkpoint.
- The scoring mix separates runs scored from fours, sixes, other shots and extras. Player totals use the official simulator scorecard at that delivery. Run-outs do not count as bowling wickets.
- If delivery history is missing, analytics waits for a complete scorebook. The existing 200-delivery history limit applies. The charts use the five-over format of the local simulator.

## Implementation and tests

React loads the analytics tab on demand. All calculations use the match feed already received by the client. No extra database, analytics service or chart library is required.

Run `npm run check` and `npm run test:integration` against the local stack. The analytics suite replays 20 matches and checks every checkpoint. It also exercises gaps, duplicates, stale history and mixed match cycles.
