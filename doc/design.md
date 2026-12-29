# Design

Taken from the owner's HRMS app (`D:\Github\Agentic-HRMS-Web`), which they named as the reference. Tokens live in `src/app/globals.css`.

- **Ground and cards:** pale grey page, white cards inside a soft 6px grey frame. The card title sits on the frame with a blue icon, and the white sheet starts under it.
- **Padding:** 24px inside cards, 20px between cards, 16px on phones. Rows are at least 44px high. The owner found the page too empty on 2026-12-30, so rows got tighter and the page wider.
- **Width:** up to 1520px. The review has three columns from 1240px, two from 900px and one below. Every other screen has a main column and a side column. No screen is one narrow column on a wide monitor.
- **Radius:** 8px chips, 10px controls, 20px card frames.
- **Colour:** black text on white. One solid blue button per screen. Blue means action or selected. Green, amber and red appear only on a status icon that has a word beside it. A soft round tint may sit behind that icon. No tinted cards, no coloured side borders.
- **Type:** DM Sans. Body 16px, secondary 14px or more, titles 18px, page title 28 to 36px. No small capitals labels above headings.
- **Client's words:** always in quotation marks. The selected quote is highlighted in the message. Vague words have a dotted underline.
- **Icons:** Lucide, 1.75px line, 20px.
- **Review order:** the counts first, then Unclear, Missing and Confirmed. What needs the user comes before what is already right. Actions on confirmed rows are icons, so they do not compete. Phones fold the confirmed points.
- **Motion:** 150 to 300ms, to show where something went: a row glides to its new group, a screen rises 12px, the current step slides. The theme grows as a circle from the top right corner in 550ms. Buttons shrink to 97% when pressed. The first page load is still, and nothing moves with reduced motion on.
- **Targets:** 44px on touch screens. Text boxes use 16px text, so iPhones do not zoom.
- **Themes:** light first, dark with the header button.
- **Words:** plain and short. Buttons name the action. No long dashes.
