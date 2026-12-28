# UAIA Gate 3.5.1 — Digital Farm Twin Interface and Inspection History

**Status:** Initial farmer-facing screen and Video Agronomist entry point implemented on main. CI is pending; device and authenticated account testing remain outstanding.

## Route
- `/farm-twin?farmId=<registered-farmer-farm-id>`
- Entry point: selected farm card in `/video-scan`.
- The screen reads farm metadata from `farmer_farms` and obtains the longitudinal timeline through `getFarmTwinTimeline`.

## Interface
- Farm identity header and inspection summary.
- Recurring specialist candidate cards with first/latest timestamps and distinct inspection count.
- Chronological inspection history, newest first.
- Expandable inspection detail: case/session IDs, crop context, timestamps, domains, observation count and evidence-reference count.
- Empty state with a direct action to start Video Agronomist.
- Pull-to-refresh, loading, access-denied/not-found and query-error states.
- Interpretation safeguards are visible in the interface.

## Security
- Farm metadata query is constrained by existing Supabase RLS.
- Timeline reads require an authenticated session and rely on RLS for field cases and specialist observations.
- No public evidence URLs or broad storage permissions are introduced.
- Inspection detail currently displays evidence-reference counts and identifiers only. Signed private evidence previews require a separate authorized preview lifecycle.

## Boundaries
- This screen is an inspection-history interface, not a 3D farm model.
- Repeated candidates do not establish field prevalence, severity, damage, or active infestation.
- A later non-detection does not prove resolution.
- No health score is displayed.
- Four spatial sampling sectors are not described as agronomic management zones.

## Validation still required
- GitHub Actions typecheck and Android export.
- Authenticated tests using at least two farmer accounts and farms to verify RLS isolation.
- Android/iOS device navigation, empty state, loading, refresh and long-history behavior.
- Verify farm IDs are sourced from `farmer_farms`, not the separate legacy `farms` table.
