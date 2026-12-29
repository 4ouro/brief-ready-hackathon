# Design

Changed on 2026-12-30 after a reference video from the owner (decision 34). Before that it followed the owner's HRMS app. Tokens live in `src/app/globals.css`.

- **Frame and panel:** an off-white frame, and one flat sage panel that holds everything. No cards, shadows or round corners. A part starts with a thin black line and a title.
- **Space:** 40px between parts, 28px on phones. The panel stands 14px from the edge, 8px on phones. Rows are at least 44px high.
- **Width:** 88% of the window, between 1520px and 2000px at most. The review has four columns from 1800px, three from 1240px, two from 900px and one below. Every other screen has a main column and a side column. No screen is one narrow column on a wide monitor.
- **Corners:** square everywhere.
- **Colour:** black on sage. One solid black button per screen. Lilac (`--mark`) means selected, and it is the colour of the one button in the header. Green, amber and red appear only on a status icon that has a word beside it.
- **Small actions:** words in brackets, such as [ Add answer ]. The brackets are drawn with CSS and screen readers skip them.
- **Text boxes:** only a line underneath. It gets thick when the box is active.
- **Type:** Inter, with its optical size axis. Body 16px, secondary 14px or more, part titles 20px. Screen titles are capitals in weight 800, 40 to 88px. The name on the first screen fills the whole panel.
- **Drawing:** black line art, made for us in `src/components/art.tsx`: a client's letter that hangs from two balloons, with a tick, a question mark and an empty circle for the three labels. It stands on the first screen and while the AI reads. Nowhere else.
- **Client's words:** always in quotation marks. The selected quote is highlighted in the message. Vague words have a dotted underline.
- **Icons:** Lucide, 1.75px line, 20px. Only where they say something: a status, or an action. Titles have none.
- **Review order:** the counts first, then Unclear, Missing and Confirmed. What needs the user comes before what is already right. Actions on confirmed rows are icons, so they do not compete. Phones fold the confirmed points.
- **Motion:** 150 to 300ms, to show where something went: a row glides to its new group, a screen rises 12px, the current step slides. The theme grows as a circle from the top right corner in 550ms. Buttons shrink to 97% when pressed. The drawing sways slowly, 5 to 7 seconds each way. Nothing else moves by itself, and nothing moves with reduced motion on.
- **First screen:** one screen, no scrolling, from 360x640 phones to large monitors. The message box and the drawing take the height that is left. Low windows drop the three labels, phones also drop the drawing. Kept reviews open from the header.
- **Small and low screens:** works from 320px, and with text at 200%. Under 500px of height the header scrolls away. Parts that can get narrow on any screen use container queries in rem, not the window width. On phones, buttons fill their row.
- **Targets:** 44px on touch screens. Text boxes use 16px text, so iPhones do not zoom.
- **Themes:** light first, dark with the header button.
- **Words:** plain and short. Buttons name the action. No long dashes.
