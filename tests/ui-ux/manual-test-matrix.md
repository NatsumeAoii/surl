# Manual UI/UX Test Matrix

Last updated: 2026-12-16 during the suggestion-audit implementation pass.
Rows marked `Covered` are verified by automated tests (see Notes); rows marked
`Pending` still need an interactive browser pass at the listed viewport.

## Viewports

| Viewport       | Width | Height | Status  | Notes                                                                                  |
| -------------- | ----: | -----: | ------- | -------------------------------------------------------------------------------------- |
| Mobile narrow  |   360 |    800 | Pending | Confirm tabs, alias prefix, and profile stack do not overflow.                         |
| Mobile wide    |   430 |    932 | Pending | Confirm stacked tool/profile order remains clear.                                      |
| Tablet         |   768 |   1024 | Pending | Confirm profile panels form a two-column row below the tool.                           |
| Desktop        |  1440 |    900 | Pending | Confirm tool/profile deck aligns at the top and footer stays balanced.                 |
| History open   |  1440 |    900 | Pending | Confirm saved links scroll inside the Profile submenu and do not increase page length. |
| History locked |   360 |    800 | Pending | Confirm My Links shows Locked before consent and does not expand into an error panel.  |

## Interaction Checks

| Check          | Expected Result                                          | Status  | Notes                                                                                                                       |
| -------------- | -------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------- |
| Tab order      | Focus follows visible workflow order.                    | Covered | Mode/profile controls are native buttons (aria-pressed), so tab order is DOM order; see `tests/ui/layout.test.ts`.          |
| Focus visible  | Every interactive control has a visible focus indicator. | Covered | `:focus-visible` rules asserted in `tests/ui/layout.test.ts` (`src/styles/index.css`).                                      |
| Primary action | Each view has one clear primary action.                  | Pending | Visual hierarchy judgement; requires the browser pass above.                                                                |
| Touch targets  | Interactive controls are at least 44px.                  | Covered | Static CSS audit: icon buttons, mode tabs, buttons, and menu items all use 44px+ min-heights in `src/styles/index.css`.     |
| Reduced motion | Motion is disabled or minimized when requested.          | Covered | CSS media query (`src/styles/index.css`) plus the JS guard in `src/lib/confetti.ts`; asserted in `tests/ui/layout.test.ts`. |
| Error recovery | Errors show user-safe messages and a clear next action.  | Covered | Error surfacing covered by `src/app/components/views.test.tsx` and `tests/ui/static-pages.test.ts`.                         |

## State Coverage

| State    | Expected Result                                             | Status  | Notes                                                                                                                           |
| -------- | ----------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Loading  | Progress is perceivable without layout jump.                | Covered | Progress component covered by `tests/ui/layout.test.ts`; layout-jump judgement still needs the browser pass.                    |
| Empty    | Empty state explains the next action without filler copy.   | Pending | History empty copy is rendered by `RightPanel`; needs visual confirmation.                                                      |
| Error    | Error is actionable and does not expose diagnostics.        | Covered | Backend errors are user-safe codes (`apps-script/combined.gs`); static error states covered by `tests/ui/static-pages.test.ts`. |
| Success  | Result is clear and copy action is available.               | Covered | `src/app/components/views.test.tsx` renders result and bulk-success states.                                                     |
| Disabled | Disabled controls explain unavailable actions where needed. | Covered | My Links locked state rendered and asserted in `src/app/components/views.test.tsx`.                                             |
