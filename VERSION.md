# Novintix Quiz Platform — build benchmark log

Every deployed build gets an entry here. The live version is shown in the corner of every page
(from `public/version.json`), so you can check what is running.

## How to check what is live
- Open `/host` and read the bottom-right footer: "Live build <version>".
- Compare it with the newest entry below. If they differ, the newest build is not deployed yet.

## How to record and deploy a new build
1. Update `public/version.json` (version = date-time IST, built = the same time in words, summary).
2. Add an entry below with the same version, the changes, and the checks you ran.
3. Double-click `Deploy to Azure.bat`. It sends the build to GitHub (`main`); GitHub Actions deploys it to Azure App Service, and the file waits until the live site shows the new version (see DEPLOY.md).

---

## 2026.12.24.1343 — current benchmark (built locally, not deployed)
- **Tidier review status.** The status line in Reviews was one long sentence naming a reviewer for every question. It is now short and grouped by reviewer, e.g. "5 of 30 approved · waiting for saurabh.rs (9), shakkil.ahamed (6)". Inside a result it lists each reviewer's question numbers. "Only mine" is hidden when you have none left.
- Checks: t40 updated, t32, t40, t41 and the full suite re-run.

## 2026.12.24.1150 — built locally, not deployed (replaced by 2026.12.24.1343)
- **Fix: Results page player cards.** A player with a long "Left page" warning (many questions) squeezed the name into one letter per line and pushed the buttons out of the card. The score and warnings column now has a limited width and wraps.
- Checks: style change only; t32, t40 and t41 re-run.

## 2026.12.24.1050 — built locally, not deployed (replaced by 2026.12.24.1150)
- **Owner or admin who is also named for some questions can review only those.** In Reviews, such a person gets "Only mine (N)" next to each result, and "Review only my questions" inside it. That shows and approves just their questions (like any reviewer); the result goes out when everyone has approved theirs. "Review all" still lets them mark and release everything.
- Checks: new suite t41 (9 checks), t40 26, t32 23, full suite run.

## 2026.12.24.1021 — built locally, not deployed (replaced by 2026.12.24.1050)
- **Fix: reviewers matching on older attempts.** A question's reviewer is now also matched by the question's wording, so attempts taken before the quiz's questions had stable ids (older games and tests) still go to the right reviewer. The quiz's missing question ids are saved when you save the reviewers.
- The owner's and admin's review page says why they see every question.
- Checks: t40 26 checks, t32 23/23, full suite run.

## 2026.12.24.1007 — built locally, not deployed (replaced by 2026.12.24.1021)
- **Fix: reviewers per question.** Reviewers could only be picked for written questions; choices for other question types were dropped, so the test fell back to "panel sees everything". Now every question can have its own reviewer. Each reviewer sees only their own questions; the result releases when every question with a reviewer, and every written answer, is approved. If you picked reviewers before this build, pick them again and save.
- Checks: t40 now 25 checks (includes a quiz with no written questions), t32 23/23, full suite run.

## 2026.12.23.1536 — built locally, not deployed (replaced by 2026.12.24.1007)
- **Reviewers per written question (optional).** On a Self Assessment with "After panel review", each written question can have its own reviewer (a person or a group), for example a subject expert. No categories needed.
  - They see only their own questions, with the learner's name, and mark them (percentage, points, comment) then "Approve my questions".
  - The result goes out by itself once every written answer is approved; the learner gets one Teams message.
  - Works for answers already waiting: assigning reviewers picks them up straight away, and each new reviewer gets one Teams message about what is waiting.
  - Questions with nobody picked go to the panel. The quiz owner and the admin can mark any question and release a result themselves, and see "2 of 3 approved, waiting for X on Q3".
  - If nobody is picked, everything works as before.
- Checks: new suite t40 (21 checks), t32 23/23, full suite run.

## 2026.12.23.1117 — built locally, not deployed (replaced by 2026.12.23.1536)
- Reviewers can write their own comment for each written answer, or use the system's comment (review page and past attempts). The comment is kept when the mark is changed.

## 2026.12.22.2315 — built locally, not deployed (replaced by 2026.12.23.1117)

Includes 2026.12.21.1709 and everything before it that was not deployed (data moves: take a backup first).

Written answers: one percentage, points from the question's points, custom points
- **What changed:**
  - A written answer is marked as one percentage (0-100), leniently, like a teacher, by reading the whole answer next to the model answer. No key points, no keywords, no quotes.
  - The mark in points = the question's points x the percentage, to the nearest half. The learner sees the percentage, the points and a short comment.
  - An answer in the middle (25-75%) or one the system is unsure about gets a second look; the two are averaged and flagged for a person to check when they differ.
  - A reviewer, the quiz owner or the admin can change the percentage or the points (the other follows). "After panel review" still waits for approval.
  - The editor no longer has key points. The explanation is the model answer. Older questions work as they are (their key points become the model answer if there is no explanation).
  - Points are Half (500), Standard (1000), Double (2000) or Custom (any whole number, 1 to 10000; 0 "No points" stays for other question types). Custom works for every question type, including written answers.
  - An answer counts as "right" in the counts at 75% or more.
- **Not changed:** a whole Self Assessment still counts each question as 1, and a written answer counts as its percentage (so dashboards and My results are unchanged).
- **Checks:** all suites pass (t25, about key points, was removed; t23, t24, t29, t33, t34 rewritten for percentage marking).

## 2026.12.21.1709 — built locally, not deployed (replaced by 2026.12.22.2315)

Includes 2026.12.21.1411 and everything before it that was not deployed (data moves: take a backup first).

Dashboard organizers: self assessments too, and clearer wording
- **What changed:**
  - A self assessment's organizer is the owner of its quiz, so self assessments now show an organizer on the dashboard, the presentation view and the export.
  - Organizer cards say "2 battles and 1 self assessment organized".
  - Winner's points for organizers apply to battles only. Self assessment owners are thanked, not scored.
- **Checks:** all suites t1–t39 pass.

## 2026.12.21.1411 — built locally, not deployed (replaced by 2026.12.21.1709)

Includes 2026.12.21.1338 and everything before it that was not deployed (data moves: take a backup first).

Dashboard: the organizer is worked out from the host
- **What was wrong:** the host was only filled in while ticking battles in the editor, so existing series showed no organizer on the dashboard.
- **What changed:**
  - The dashboard now takes each battle's organizer from the host who ran it, with their name. Nothing needs saving or re-ticking.
  - An email typed in the editor for a battle still replaces the host.
  - Battles with no known host show no organizer.
  - The winner's points for organizers stay opt-in per series.
- **Checks:** all suites t1–t39 pass (t39 covers host default and override).

## 2026.12.21.1338 — built locally, not deployed (replaced by 2026.12.21.1411)

Includes 2026.12.18.1500 and everything before it that was not deployed (data moves: take a backup first).

Dashboard series: the organizer comes from the host
- **What was wrong:** the series editor asked for an "Organizer email" for each battle, but the host who ran the battle is already known. A typed name like "safiyamary" was rejected as not an email.
- **What changed:**
  - Each battle in the list now shows "hosted by <name>".
  - Ticking a battle fills the organizer with that host's email. Change it if someone else organized, or clear it for none.
  - The sources list now returns the host's email and name for each battle.
- **Checks:** all suites t1–t39 pass (new t39 covers the host email on battles).

## 2026.12.18.1500 — built locally, not deployed (replaced by 2026.12.21.1338)

Includes 2026.12.18.1333 and everything before it that was not deployed (data moves: take a backup first).

Long answer options fit in their boxes
- **What was wrong:**
  - Answer boxes had a capped height (96 px on the player screen), so long answers were cut off at the top and bottom.
  - A long word with no spaces (e.g. "Hold/Return-for-rework_…") widened its column past the card. On phones it made the whole page wider than the screen.
- **What changed:**
  - The two columns are always equal.
  - Answer text wraps inside its box; normal words wrap whole, and only very long unbroken strings are split.
  - Boxes grow to fit their text, and the question card scrolls if it ever needs to.
  - On phones, a question with any long answer shows one answer per row. Short answers keep the 2×2 tiles.
- **Screens:** the player screens (Quiz Battle and Self Assessment, phone and laptop), the host's live screen and the big-screen board.

Checks: every suite passes (t1–t38, including new t38: long answers measured on all six screens, nothing spills, and no page is wider than the screen).

---

## 2026.12.18.1333 — built locally, not deployed (replaced by 2026.12.18.1500)

Includes 2026.12.18.1310 and everything before it that was not deployed (data moves: take a backup first).

Tell people in Teams
- **One "Who to tell" box** replaces the list of group checkboxes:
  - **Picking from a list:** click the box and the groups show as a list to pick from. Type and it finds groups, people the site knows (by name or email), or any work email typed in full.
  - **The chosen list:** chosen groups and people show below the box, each with ✕ to remove. The groups of a Battle or Self Assessment are already filled in.
  - **Keyboard:** Enter adds the first match, and the arrow keys move through the list. The list closes after each pick.
- **Individual people** get a personal Teams message (the Workflows bot), so "Message each person" must be ticked for them.
  - A person who is also in a chosen group gets only one message.
  - Group chats (💬) are still posted to for the groups.

Fixed
- **Review-panel Teams messages** (someone waiting for review, and the result released) sent the recipients as plain addresses. The personal-messages workflow reads each recipient's `email`, so in real Teams they would not have arrived. They now use the same format as announcements.

Checks: every suite passes (t1–t37, including new t37: people one by one, groups and people together without repeats, the picker in the browser; t32 now checks the recipient format).

---

## 2026.12.18.1310 — built locally, not deployed (replaced by 2026.12.18.1333)

Includes 2026.12.18.1257 and everything before it that was not deployed (data moves: take a backup first).

- **Teams alerts → Recently sent:**
  - It shows the newest 10.
  - **Show all N** opens the rest (up to the 30 that are kept), and **Show fewer** closes them again.

Checks: every suite passes (t1–t36, including new t36: 10 shown, Show all and Show fewer).

---

## 2026.12.18.1257 — built locally, not deployed (replaced by 2026.12.18.1310)

Includes 2026.12.18.1217 and everything before it that was not deployed (data moves: take a backup first).

Less text on the pages
- **Teams alerts:**
  - It is now two short cards, "Alerts in a Teams channel" and "Personal messages (optional)". Each shows just its address field, choices and buttons.
  - The setup steps, the Power Automate expressions and the notes are behind "ⓘ How to get this address" and "ⓘ What this is and how to set it up".
- **Groups → Teams chat:** the steps are behind "ⓘ How to link a chat".
- **Help bubbles with steps are wider:**
  - They open above the button when there is more room there, and always fit in the window.
  - Long ones scroll inside, and scrolling inside no longer closes them.
  - The expressions can be selected with one click.

Deploy
- **Deploy to Azure tidies Downloads:** after taking the newest build, it keeps the 2 build zips downloaded last and moves older `novintix-quiz-azure-*.zip` files to the Recycle Bin. Nothing else is touched. The deploy window now says "Novintix Quiz Platform". DEPLOY.md is updated.
  - This takes effect from the deploy *after* the one that brings it in, because a deploy runs the script that was already in the folder.

Checks: every suite passes (t1–t35). Screens checked: Teams alerts and New group, with the help open.

---

## 2026.12.18.1217 — built locally, not deployed (replaced by 2026.12.18.1257)

Includes 2026.12.18.1205 and everything before it that was not deployed (data moves: take a backup first).

Self Assessment settings no longer go back after saving
- **The problem:** on the Self Assessment tab, the editor's bottom **Save** saved only the questions, then reloaded the tab from the last saved settings. A new total time (or any other change on the tab) went back to the old value, for example 60 minutes.
- **The fix:**
  - On the Self Assessment tab, the bottom **Save** now saves the questions *and* the Self Assessment settings ("Saved, with the Self Assessment settings").
  - **Save & launch** (a Quiz Battle action) is hidden on that tab.
  - The tab's own Save works as before.

Checks: every suite passes (t1–t35, including new t35: the total time is kept by both Save buttons and by saving on the Questions tab).

---

## 2026.12.18.1205 — built locally, not deployed (replaced by 2026.12.18.1217)

Includes 2026.12.18.1037 and everything before it that was not deployed (data moves: take a backup first).

Panel review (Self Assessment settings → Show the right answer → **After panel review**)
- **The quiz owner chooses reviewers:** anyone who signs in with Microsoft, by name, email or group. At least one reviewer is needed.
- **The person sees no score** when they finish: "Your answers are with the review panel". The report and My results say "Waiting for review".
- **The reviewers get a Teams message** (personal-messages workflow) with a link to the new **Reviews** page. The menu shows **Reviews (n)** for anyone on a panel, including members.
- **The review screen** shows every answer:
  - Each key point of a written answer has its own marks box, out of that point's fixed marks, in halves.
  - Beside each point is the system's suggestion: given or not, the reason, the quoted words, and ⚠ where the system was unsure.
  - The buttons are **Use the system's marks** (per answer, or for all answers), **Use the system's feedback** (for the comment) and **↻ Mark again**.
  - Release waits until every written answer is marked.
- **One reviewer releases it:** **Approve and release**. The person then sees the score, the reviewer's comment and name, and gets a Teams message. Reviewers can still view released ones.

Fairer marking of written answers
- **Meaning, not wording:** the instructions now accept synonyms and equivalent terms ("decline" = "reject"). For a list of names or options, naming each item counts. Exact wording is needed only when the question asks for the exact term.
- **The quote check is fair:**
  - A single listed word counts.
  - Small differences, such as a missed word, are allowed.
  - Made-up words are still refused.
  - This was the cause of "Not given: this could not be found in your answer".
- **A second look:** when any point is not given, a second marker checks those points again. Points still in doubt are flagged ⚠ for the reviewer or owner. The person does not see the flag.
- **The comment always agrees with the marks.**
- **↻ Mark again** (on the owner's written-answer card and the review screen) re-marks old answers with the new rules. Marks given by hand are kept; the system's new suggestion is shown beside them.
- **The quiz owner's written-answer card** also uses marks boxes per point, out of each point's fixed marks, in place of ticks.
- **Part marks** show as ◐ for the person.

Name and icon
- **Every page title is "Novintix Quiz Platform".** The browser-tab icon is the orange X from the Novintix logo on navy, also used for phones' home screens. Teams cards and reports use the new name too.

Checks: every suite passes (t1–t34, including new t32 panel review API 22, t33 panel review in the browser 22, t34 marking 12). Screens checked: the Self Assessment tab, the reviewer picker, the person's waiting screen, the review screen and the owner's marks.

---

## 2026.12.18.1037 — built locally, not deployed (replaced by 2026.12.18.1205)

Includes 2026.12.18.0851 and everything before it that was not deployed (data moves: take a backup first).

Timers while marking and reviewing
- **"Show the right answer: after each question":**
  - **While a written answer is marked,** every timer is paused. The person sees "The system is checking your answer… ⏳ Your timer is paused".
  - **Once the marks or the right answer are shown,** there are **30 seconds of review** with timers still paused: "⏳ Review time 0:30 (timer paused)".
  - **After those 30 seconds,** the next question's time (and the total clock) starts, although the next question opens only on **Next**: "⏱ Next question: 0:19 left. Press Next."
  - **If that time runs out before Next,** the question counts as not answered, and the next screen says it was skipped.
  - **The server enforces this:** Next starts the question's time from the end of the review if it has passed, and a page reload changes nothing.
- **"At the end": no waiting.** A written answer is marked in the background, and the next question opens at once with its full time. The result screen waits for any marks still being made, with no timer running.

Removed: AI feedback
- **Gone:**
  - "✨ Get AI feedback" after Quiz Battles and on Self Assessment reports
  - the feedback column in Results, and the feedback route
  - personal-feedback.js, ai.js, azure-openai.js and the Azure OpenAI settings (from .env.example too)
- **Feedback saved before** is no longer shown.

Help behind ⓘ
- **A shared ⓘ help button:** tap to open a small bubble, tap again, elsewhere, or Esc to close. One opens at a time, and it is drawn above everything on the page.
- **Every page's explanation under its title** is now an ⓘ beside the title.
- **29 long explanation paragraphs became "ⓘ Help"**, across Results, Groups, System status, Teams alerts, Manage hosts, the editor, the Self Assessment tab, Music library, the live game and the Dashboard.
- **Kept visible:**
  - live details (game times, who is still to join)
  - warnings
  - anything about deleting or losing data
  - short hints under choices
- **The Explanation field labels** in the editor are short, with ⓘ. The writing-box instruction is one sentence.

Wording
- **People taking assessments** never see "Claude": "The system is checking your answer…", "The system is still checking it…", "It could not be checked just now".
- **Hosts** see "Made by the system", "Marked by the system" and "The system makes these from the explanation". Error messages say "Key points could not be made…".
- **System status** still names Claude, where the key is set up.
- **The ⏸ symbol** (missing in some fonts) is now ⏳, including the paused total clock.

Checks
- **New:** 9 checks on timing. They cover:
  - a slow-marked written answer: about 12 s of marking, then the review starts, and the total clock does not run while marking
  - Next inside the review: the next question gets its full time
  - reading past the review: the next question's time was already running
  - far too long: the question is skipped
  - at the end: no wait, and the next question gets its full time
- **New:** 20 checks in a browser on help. They cover:
  - four pages: no explanation paragraph under the title, an ⓘ beside it, opening and closing with Esc
  - Help lines on System status
  - one bubble at a time, and a second tap closing it
  - no page errors
- **Also checked in a browser:**
  - the review countdown changes from "Review time" to "Next question: 0:19 left"
  - a menu crawl shows no page errors for any role
- **Updated:** wording checks.
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 14, 9, 17, 4, 11, 6, 25, 20, 10, 19, 22, 25, 11, 8, 14 and 5.
- **Test runs only:** they may shorten the review time (TEST_REVIEW_MS, honoured only with the test sign-in on).

## 2026.12.18.0851 — built locally, not deployed (replaced by 2026.12.18.1037)

Includes 2026.12.18.0819 (Claude key on System status), 0811 (banks moved into quizzes), 0755 (the new editor) and everything before that was not deployed. **Take a backup before deploying: this build moves data twice (banks into quizzes, then Self Assessments into one per quiz).**

Self Assessment and Knowledge Tests are one feature: "Self Assessment"
- **One per quiz,** set up in the quiz's **📝 Self Assessment** tab. The editor's tabs are now Questions · Quiz Battle settings · 📝 Self Assessment (L&D: Questions · Self Assessment).
- **Settings:**
  - **Title.**
  - **Show the right answer:** after each question (the default for new ones: the person sees right or wrong and the explanation, then presses Next) or at the end (like an exam).
  - **Which questions:** All (with "Keep the quiz's order", on by default), Some at random, or A mix by category and difficulty.
  - **Time per question:** each question's own time (the default), the same for every question, or no limit.
  - **Also:** optional total time, opening and closing dates, groups, and open or closed.
- **Written answers are included** and marked by Claude, whether answers show after each question or at the end.
- **Removed:** the Knowledge Tests menu item. Old buttons and links to that page open Quizzes with the "Self Assessment open" filter.
- **Quizzes:**
  - **Each card shows its Self Assessment:** "📝 Self Assessment · open / open until … / closed …", which opens the tab. A quiz without one has "📝 Set up a Self Assessment".
  - **The old Self Assessment switch is gone from the cards.**
  - **The filter is now:** Self Assessment open / not open / none.
- **Results:**
  - **Tabs:** Quiz Battles and Self Assessment (L&D: Self Assessment).
  - **Earlier Self Assessments** (from before today) are listed below, with their retake requests.
  - **Each person on an assessment's results page has "✍ Answers",** which opens their answers, where written answers can be re-marked.
- **L&D accounts** start on Quizzes. The start page no longer sends them to the old Knowledge Tests page; before this fix that caused an endless loop. Their Quizzes page does not ask for live games.
- **Wording:** "Knowledge Test" is now "Self Assessment" on screen, in reports, in Teams messages, in Teams retake alerts and in Excel file names. The folder of moved banks keeps the name "Knowledge Tests".
- **The one-time move** (migrate:self2assess), done at the first request that reads quizzes, assessments or results:
  - **A quiz that had both** keeps its test's settings. Its old Self Assessment code also opens it.
  - **A quiz that had only Self Assessment** gets one with the same behaviour:
    - all questions, in the quiz's order
    - answers after each question
    - each question's own time (or none)
    - the same total time
    - open if Self Assessment was on
  - **Old links keep working:** 8-character Self Assessment links and codes open the new one (join box, /play and the old info route all point to it).
  - **"Taken once per email" carries over:** someone who took the old Self Assessment can't take it again without a retake.
  - **Waiting retake requests carry over.**
  - **Earlier attempts and results stay as they were.**
- **Server:**
  - assessments have reveal, keepOrder and timing ('quiz', 'same' or 'none')
  - attempts carry quizId, so Dashboard series and My results count them as Self Assessments
  - the host's answers view (and written-answer marking) works for them

Checks
- **New, in a browser and on the server:** 25 checks. They cover:
  - the old Self Assessment moved, its old link pointing to it, and its settings (after each question, own times)
  - someone who took the old one counts as having taken it
  - no Knowledge Tests menu
  - "Set up a Self Assessment" on a card
  - the tabs and the settings (answers after each question by default)
  - setting it up, with its code
  - a person sees the quiz's order and a question's own time (15 s), then the right answer and explanation, then Next
  - switching to "at the end" (no answer shown)
  - the host opening a person's answers
  - the card line and the filter
  - the Results tabs
  - the L&D menu and editor tabs
  - no stray "null"
  - no page errors
- **Updated for the change:** the Teams message wording; written answers included in assessments; Next pressed when answers show after each question.
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 14, 9, 17, 4, 11, 6, 25, 20, 10, 19, 22, 11, 8, 14 and 5.

## 2026.12.18.0819 — built locally, not deployed (replaced by 2026.12.18.0851)

Includes 2026.12.18.0811 (Knowledge Tests merged into Quizzes, which moves banks into quizzes: take a backup first) and everything before it that was not deployed.

The Claude key from System status (no Azure access needed)
- **System status → Written-answer marking** has a form for when there is no key in the Azure settings:
  - paste the key (a hidden field)
  - choose the model: Claude Haiku 4.5 (default) or Claude Sonnet 4.5
  - press **Save and check**
- **The key is checked with Anthropic before it is saved,** using a free call that lists models.
  - A wrong format is refused ("starts with sk-ant-"), and so is a key Anthropic does not accept.
  - If Anthropic cannot be reached, nothing is saved.
- **It is kept scrambled** in the database (settings:anthropic):
  - AES-256-GCM, with a key made from the app's SESSION_SECRET
  - a database export or backup alone does not reveal it
  - **If SESSION_SECRET changes,** the card says to paste the key again.
- **It is never sent back to the browser.** The card shows "Connected · model · key ending …abcd" and when it was saved, with **Replace key** and **Remove key** (confirmed).
- **A key in the Azure settings (ANTHROPIC_API_KEY) always wins.** The card then says "key in the Azure settings", and notes any pasted key that is not being used.
- **Admin only:** the routes are POST and DELETE /api/admin/marking/key. Marking and key-point making read the key (Azure first, then the pasted one), re-reading it at most once a minute.
- **Cost line:** shows "under $0.01" instead of "about under $0.01".

Checks
- **New:** 11 checks, with the server started without an Azure key, as on the live site. They cover:
  - not connected at first
  - only the admin can set it
  - a wrong format refused
  - a key Anthropic refuses not saved
  - a good key saved and connected
  - the key never sent back, and not in the backup files
  - key points made, with the pasted key sent to Claude
  - removing it
- **Also checked:**
  - the saved record holds only iv, enc and tag (no readable key)
  - in a browser: pasting, Save and check, then the card showing "key ending …wxyz", with no page errors
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 14, 9, 17, 4, 11, 6, 25, 20, 10, 19, 22, 14, 8, 14 and 5.

## 2026.12.18.0811 — built locally, not deployed (replaced by 2026.12.18.0819)

Includes 2026.12.18.0755 (the new question editor) and everything before it that was not deployed. **Take a backup before deploying: this build moves question banks into quizzes.**

Step 2 of 2: Knowledge Tests merged into Quizzes
- **One library.** Every quiz can run three ways. The quiz editor has tabs: Questions · Settings (Quiz Battle timing and scoring) · Self Assessment · 🧮 Knowledge Test.
- **Self Assessment tab:** the on/off switch, total time, Copy link and Tell people in Teams, without leaving the editor. The quiz endpoint now also returns the Self Assessment state.
- **🧮 Knowledge Test tab:** one test per quiz, with its own link and code.
  - **Which questions:**
    - **All** (everyone gets every question, in a different order)
    - **Some, at random** (N for each person)
    - **A mix by category and difficulty** (rows such as "2 of any difficulty from Safety" plus "1 hard from Quality", each showing how many are available)
  - **The other settings:** time per question (or no limit), optional total time, opening and closing dates, groups (who may take it), and accepting attempts on or off.
  - **When the test exists:** Copy link, Tell people in Teams, and Results.
  - **Written answers** are left out of tests (they are for Self Assessment).
  - **The test uses the saved quiz.**
- **Knowledge Test labels on questions** (optional): each quiz question can have a category (suggested from the quiz's other categories) and a difficulty. These are used only by a test's mix.
- **The Knowledge Tests page** is now a list of every test: its quiz, how questions are picked, its code, and whether it is open, with Edit (opens the quiz's test tab), Copy link, Teams and Results. "Make a Knowledge Test" picks a quiz, or makes a new one.
- **Quiz cards** show "🧮 Knowledge Test · open / open until … / closed …", which opens the test tab.
- **Moving the banks, once, at the first visit:**
  - **What happens to each bank:** every bank with questions or a test becomes a quiz.
    - It goes in the "Knowledge Tests" folder.
    - It keeps the bank's owner, shares, questions and question ids, and each question's category and difficulty.
  - **Tests:** each bank's test now takes its questions from that quiz, keeping its rows as a mix.
  - **Unchanged:** test codes, links, attempts, retakes and results.
  - **The bank records are kept** (not shown), and a record of the move is saved (migrate:banks2quizzes).
- **L&D Lead and L&D Coordinator:**
  - **Menu:** Quizzes and Knowledge Tests.
  - **What they work on:** their own quizzes and quizzes shared with them; the L&D Lead also sees every L&D account's quizzes.
  - **Editor tabs:** Questions and Knowledge Test only.
  - **Not available to them:** Host battle, Self Assessment, and Save & launch. The server refuses battles and Self Assessment for L&D accounts.
- **Server:**
  - tests can have quizId; pick ('all', 'random' or 'mix'), plus count
  - mix rows have an optional category and difficulty ('any')
  - the time per question comes from the test
  - the quiz list includes each quiz's test
- **Removed:** "Copy to question bank" in the editor.

Checks
- **New, on the server:** 22 checks. They cover:
  - the bank becoming a quiz with its test, labels, ids and shares
  - the old test link still working and drawing correctly
  - the move happening once
  - labels being optional
  - All (the written answer left out, the test's time used)
  - one test per quiz
  - Random, with limits
  - Mix rows, and refusing short rows
  - the test list naming its quiz
  - L&D making quizzes and tests but not battles or Self Assessment
- **New, in a browser:** 14 checks. They cover:
  - the Knowledge Tests page, including the moved bank
  - making a mixed test from the quiz tab, with the available counts
  - the code shown
  - labels saved on a question
  - Self Assessment switched on from its tab
  - the quiz card line
  - a person joining and starting the test
  - the L&D menu, editor tabs and no launch
  - no page errors
- **Updated for the merge:** 3 older checks (they now pick the right quiz, and L&D can open their quizzes).
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 14, 9, 17, 4, 11, 6, 25, 20, 10, 19, 8, 14 and 5.

## 2026.12.18.0755 — built locally, not deployed (replaced by 2026.12.18.0811)

Includes 2026.12.18.0738 (written answers from the explanation), 0717 and the 2337 Dashboard fixes.

Step 1 of 2: the new question editor (step 2 merges Knowledge Tests into Quizzes)
- **Outline plus one question.** On the left is a list of every question: number, type icon and text. Click one to open it on the right. Only that question is open, so the page no longer runs for screens.
  - **Moving around:** Previous / Next buttons, Alt + ↑ / ↓ from anywhere, and ↑ ↓ keys in the outline.
  - **Search** filters the outline by question text or options.
  - **⚠ marks** questions that need fixing (no text, too few options, no correct answer, no accepted answer, incomplete pairs, no picture or box, no explanation for a written answer), plus anything the server reported. The top shows "⚠ n to fix".
  - **Problems from saving or launching** are listed as links. Clicking one opens that question. Opening the editor from a failed launch goes straight to the first problem.
  - **"＋ Add a question…"** (in the outline, and again after the last question) adds the chosen type just after the open question and opens it.
  - **Reordering:** drag a question in the outline, use ↑ ↓ on the question, or "⇅ Reorder by number" (type new numbers in the outline). The old Above / Below / Question no. controls are gone.
- **Quiz settings are in a Settings tab** beside "Questions (n)": total time, reading time, no timer per question, speed scoring and streak bonus. The quiz title stays above both tabs.
- **On a phone,** the outline is the first screen. Tapping a question opens it, with "← All questions" to go back.
- **Knowledge Test banks use the same editor.** The duplicate Excel buttons under the bank list are removed; they stay at the top.
- **Faster:** only the open question is built, instead of every question on every change.

Checks
- **New, in a browser:** 19 checks. They cover:
  - 12 questions in the outline, with one open
  - opening a question from the outline, Next, and Alt + ↑
  - edits showing in the outline
  - search
  - adding after the open question
  - the ⚠ mark appearing and clearing
  - drag to reorder
  - the Settings tab
  - saving with the new order
  - on a phone: the outline, one question, and back
  - fitting a phone screen
  - no page errors
- **The written-answer browser checks are updated** for "Add a question" (20).
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 14, 9, 17, 4, 11, 6, 25, 10, 8, 14 and 5.

## 2026.12.18.0738 — built locally, not deployed (replaced by 2026.12.18.0755)

Includes 2026.12.18.0717 (written answers) and the 2337 Dashboard fixes.

Written answers: key points come from the explanation
- **You write only the Explanation** (what a good answer says, up to 2,000 characters; required for a written answer).
- **When the quiz is saved,** Claude reads the explanation once and makes the key points: 2 to 6 short points, each 1 to 3 marks by importance, taken only from the explanation. They appear under the question, marked "Made by Claude from your explanation".
- **Everyone is marked on those same points.** They are not worked out again for each person.
- **When they are made again:**
  - **Saving again with the same explanation** asks Claude nothing.
  - **A changed explanation** makes new points on the next save.
  - **Points you edit** (text, marks, adding or removing) become yours ("Set by you") and stay as they are when the explanation changes. "↻ Make again from the explanation" hands them back to Claude.
- **The explanation is the model answer for marking.** It is shown to the person after they answer, in place of the separate model answer.
  - **The model answer box** is gone for new questions. It still shows on older questions that have one.
- **When key points cannot be made:**
  - **No explanation:** "write the explanation; Claude makes the key points from it".
  - **Claude fails, or is not connected:** one clear message, and the quiz is kept as a draft. Save again, or add the points yourself.
- **While saving,** a note says "Claude is making the key points from your explanation".
- **Server:**
  - the quiz save route makes the points (makeKeyPoints in src/marking.js: forced tool call, temperature 0, 2 tries)
  - question fields: kpSource ('claude' or 'host') and kpFor (the explanation they were made from)
  - usage is counted with marking
- **Unchanged:** the battle Points setting stays hidden for written answers, and the ✍ symbol shows part marks.

Checks
- **New:** 10 checks. They cover:
  - points made from the explanation, with marks, in one request
  - no new request for the same explanation
  - new points for a new explanation
  - host-edited points kept
  - a missing explanation
  - Claude failing
  - marking against the made points (3 of 5, explanation shown, score 0.6)
- **The browser checks are updated (19):** before saving, points come from the explanation; after saving, Claude's points and the total are shown; the explanation shows after answering; 3 of 4 marks gives 0.8; the host makes it 4 of 4.
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 14, 9, 17, 4, 11, 6, 25, 8, 14 and 5.

## 2026.12.18.0717 — built locally, not deployed (replaced by 2026.12.18.0738)

Includes the Dashboard fixes in 2026.12.17.2337.

Written answers in Self Assessments, marked by Claude
- **A new question type: Written answer** (Self Assessment only).
  - **In the quiz editor** ("+ Written answer", or Type → Written answer):
    - key points to look for, each 1–5 marks, with the total shown
    - an optional model answer
    - a word limit (50–800)
    - its own time, 2–30 minutes (10 by default)
  - **Not offered** in Knowledge Test banks.
  - **Quiz Battles leave written answers out**, and the host is told how many. A quiz with only written answers cannot be launched as a battle.
- **Taking it:**
  - **The page:** a writing box with a live word count. Pasting is turned off, and what is typed is kept in the browser if the page reloads.
  - **When time runs out,** what is written so far is sent.
  - **The lobby** says the assessment includes written answers.
- **Marking:**
  - **Model:** Claude, by default claude-haiku-4-5, through the Anthropic API.
  - **How:** each key point is given when the answer covers it in meaning. The reply comes back in a fixed shape (a forced tool call) at temperature 0.
  - **The answer is data:** it is sent as data and is not followed as instructions.
- **The self-check:** every point Claude gives must quote the person's own words.
  - The app looks for the quote in the answer, ignoring case, punctuation and spacing, and needing at least 2 words.
  - If the quote is not there, the point is not given ("could not be found in your answer").
- **Timing:**
  - **During the assessment:** marking starts when the answer is submitted. The person sees "Marking your answer…" and then their marks: each point ✓ or ✗ with a reason and the quote, a comment, and the model answer.
  - **If Claude takes over 12 seconds,** they are told it is still being marked and carry on. The result screen waits for the marks.
  - **After a server restart,** answers that were being marked are marked again.
- **When marking fails twice,** the answer is kept with 0 marks and marked for the host. Without a key, the same happens for every answer.
- **Score:** a written answer counts as 1 question, like the others, worth marks got ÷ marks possible, to 1 decimal (2 of 3 marks = 0.7).
- **The person's report** shows each key point with ✓ or ✗, the reason, the quote and the comment.
- **The host's review:**
  - **Where:** Results → Self Assessment → the person.
  - **What it shows:** the written answer, each key point with its reason and quote, the comment and the model answer.
  - **Changing marks:** the quiz owner or the admin can tick or untick points and press Save marks. This replaces Claude's marks for that answer ("Marked by hand"), and the score updates. Other hosts can only view.
- **System status** has a new card, "Written-answer marking":
  - connected or not, and the model
  - answers marked and failed, today and over the last 30 days
  - an estimated cost
- **Settings** (in .env and Azure; .env.example updated):
  - ANTHROPIC_API_KEY (required for marking)
  - ANTHROPIC_MODEL (optional)
  - The key is never in the code.
- **Saving safely:** changes to an attempt are saved one at a time, so marks that finish in the background never overwrite a newer answer.

Checks
- **New, on the server:** 25 checks, against a local stand-in for Claude. They cover:
  - key points are required
  - the fields are kept
  - battles leave written answers out, or refuse a quiz with only written answers
  - the person never sees the key points
  - 4 of 5 marks with quotes, and the score 1.8
  - the exact request: key, API version, temperature 0, forced tool, model
  - made-up quotes are refused
  - failing twice leads to host marking (3 of 5, score 1.6); other hosts are refused; only written answers can be marked by hand
  - slow marking, with the marks arriving later
  - the word limit on the server
  - the report
  - System status
- **New, in a browser:** 16 checks. They cover:
  - the editor
  - the lobby
  - the writing box, word count, blocked pasting and a reload keeping the draft
  - the marks with the quote, and the result of 0.7
  - the host changing the marks
  - the System status card
  - fitting a phone screen
  - no page errors
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 14, 9, 17, 4, 11, 6, 8, 14 and 5.

## 2026.12.17.2337 — built locally, not deployed (replaced by 2026.12.18.0717)

Dashboard fixes
- **Summary tiles** (Events, People, Average accuracy, Leading): the label, number and note ran together on one line, for example "Events55 battles".
  - **Cause:** their styles (qcc-cards, qcc-card) were removed with Crossroads, which shared them.
  - **Fix:** the styles are back, as before.
- **Ranking and event tables, and the event rows:** these had lost their styles too (ct-table, ct-tablewrap, ct-row, ct-row-main, ct-row-actions, ct-check). They are restored, with numbers right-aligned in even columns.
- **Stray "null" text:** "null" or "nullnull" showed between sections when a section was empty, such as no Top 3, no organizers or no event grid. The page now skips empty sections.
- **Other pages:** every page script was checked for the same two problems. No other unstyled names or stray "null" were found.

Checks
- **All checks pass:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 14, 9, 17, 4, 11, 6, 8, 14 and 5.
- **In a browser:** a series with two battles shows the tiles, Top 3, ranking table and event list correctly, with no "null" text and no page errors.

## 2026.12.17.2004 — deployed

Includes 2026.12.17.1922 (group suggestions) and the 1742 fix.

Everyone who took part is suggested
- **What was missing:**
  - The people directory, used by group suggestions and the share window, only knew people who had signed in with Microsoft since it began, plus people already in a group.
  - Players from earlier Quiz Battles, Knowledge Tests and Self Assessments who had not signed in again were missing.
- **Now it also takes names and emails from all saved results:**
  - Quiz Battle players
  - Knowledge Test and Self Assessment takers
  - old players under a typed name, for the email the admin linked them to
- **Which name is used:**
  - first the Microsoft account name
  - then the name in a group
  - then the latest name the person used in a quiz (spacing tidied)
  - entries without an email are left out
- **Reading:** the results are read at most every 10 minutes, since they are large.

Checks
- **New:** 6 checks. They cover:
  - a battle player who never signed in, listed with their name
  - a test taker
  - an outside email from an old battle
  - typed names without emails left out
  - a Microsoft name kept over an old typed name
  - the share window finding them too
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 14, 9, 17, 4, 11, 8, 14 and 5.

## 2026.12.17.1922 — built locally, not deployed (replaced by 2026.12.17.2004)

Includes the fix in 2026.12.17.1742 (stars and folder chips; pages refresh when files change).

Groups: fill in people who have used the site
- **Suggestions while typing.** Typing at least 2 letters in a Name or Email cell lists matching people.
  - **Who is listed:** everyone who has signed in at least once, plus anyone already in a group. It shows up to 8, people who signed in first.
  - **What each shows:** name, email, job title and department, from Entra ID.
  - **Searching:** any words match, in any order, against the name or email.
  - **Not listed:** people already in this group.
- **Picking someone** (click, or ↓ then Enter) fills their name, email and department, then moves to the next row's Name, adding a row if needed. Escape closes the list.
- **A known email typed in full** fills the empty Name and Department when you leave the cell.
  - **Pasting or importing:** pasted emails and Excel or CSV imports also fill blank names and departments for known people. New emails are left as they are.
- **Small screens:** the list stays under its cell when the page scrolls (as phones do when the keyboard opens), and fits the screen.
- **Server:**
  - GET /api/people?all=1 returns everyone known, up to 5,000, to hosts, L&D and the admin.
  - The directory now includes each signed-in person's department, job title and a signed-in mark.
  - Their Microsoft name is preferred.

Checks
- **New:** 11 checks, in a browser. They cover:
  - the directory having the department
  - players being refused
  - suggestions with departments
  - picking filling all three and moving on
  - a typed email filling in
  - people already in the group not suggested
  - Escape
  - pasted emails, known and new
  - fitting a phone screen
  - no page errors
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 14, 9, 17, 4, 8, 14 and 5.

## 2026.12.17.1742 — built locally, not deployed (replaced by 2026.12.17.1922)

Fix for 2026.12.17.1736
- **What went wrong:**
  - The server started before the deploy had finished copying files. It read and kept the old host page (without the new styles) while loading the new quiz-list code.
  - So the folder chips were unstyled, and the ☆ pin took the old red map-marker style called "pin", covering the tick box.
- **Pages and version now refresh on change.** The server checks each page file, and version.json, on every page request and reads them again if they changed. A half-finished deploy can no longer leave an old page in place until the next restart.
- **The pin has its own style name** (qpin), so it cannot pick up the marker style.

Checks
- **New:** 4 checks.
  - a changed page is served without a restart
  - a new version reaches the page and its script links
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 14, 9, 17, 8, 14 and 5.
- **In a browser:** the stars and tick boxes sit side by side, the folder chips are styled, and there are no page errors.

## 2026.12.17.1736 — deployed (the server kept an old host page from mid-deploy: red stars, unstyled folder chips)

Includes 2026.12.17.1722 (load during games) and 2026.12.17.1329 (simpler host requests), neither deployed on its own.

Organising the Quizzes page
- **Folders.** Each quiz can be in one folder.
  - **Chips above the list:** All, each folder and No folder, each with its count. Click one to see only that folder.
  - **Moving:** tick quizzes, then 📁 Move to folder. Type a new name or pick an existing one. "Take out of folder" empties it.
  - **Rename folder** appears when a folder is chosen.
  - **Who sees and changes them:** everyone who can see a quiz sees its folder. Its owner and the admin can move it; others' quizzes are skipped, and the message says how many.
  - Saving in the editor keeps the folder.
- **Archive instead of delete.** Tick quizzes, then 📦 Archive.
  - **Results:** they leave the list but keep all their results.
  - **Self Assessment:** it turns off, and cannot be turned on while archived.
  - **Getting them back:** the 📦 Archived chip shows them, with ↩ Restore. They return to their folder.
- **Last run** on every quiz, for example "last run 3 Dec · 5 times", or "never run".
  - **Counting:** each Quiz Battle launch counts.
  - **Earlier runs:** filled in once from the saved results. A result is matched by quiz, or by title where exactly one quiz has that title.
  - **Sorting and filtering:** a new sort, Recently run, and a filter for "Not run in 3 months" or "Never run".
- **☆ Pin.** Each person pins their own quizzes, and pinned quizzes stay at the top of their list.
- **Tidier toolbar:**
  - The toolbar keeps search, sort, ⚙ Filters and Cards/List.
  - Owner, Self Assessment, last run and edited dates sit under Filters, with the number of filters in use and Clear filters.
  - Choices are remembered in the browser; the search box is not.
  - The list shows 30 at a time, with Show more.
- **Server:**
  - POST /api/quizzes/organise (folder, renameFolder, archive, restore)
  - POST /api/quizzes/:id/pin
  - quiz fields: folder, archived, archivedAt, lastRunAt, runs
  - pins:<userId>
  - saved results now keep quizId
  - a one-time count of earlier runs (migrate:quizruns)

Checks
- **New:** 17 checks. They cover:
  - folder names tidied
  - other people's quizzes not moved
  - the editor keeping the folder
  - rename
  - archive turning Self Assessment off and blocking it
  - restore
  - pins per person
  - a launch counting as a run
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 14, 9, 8, 14 and 5.
- **In a browser:**
  - folder chips, list and card views, Move to folder, Archived and Restore all work
  - Filters stays closed until opened
  - no page errors
  - fits a phone screen

## 2026.12.17.1722 — built locally, not deployed (replaced by 2026.12.17.1736)

Includes everything in 2026.12.17.1329 (simpler host requests), which was not deployed on its own.

Load during games (System status)
- **A new card on System status, "Load during games".** It covers each Quiz Battle and shows:
  - the game, its code and host
  - when it ran and for how long
  - the most players connected at once, of everyone who joined
  - peak memory, with % of the plan
  - peak processor (share of the plan's processor)
  - the slowest server response
  - how many games ran at the same time
  - a verdict: Comfortable, Busy or Strained
- **How it works:**
  - **Readings:** while a battle runs, the server is read every 5 seconds and the highest values are kept.
  - **Saving:** every minute while it runs, and once more when it ends. A restart mid-game loses at most a minute of readings.
  - **Storage:** records are kept for 90 days (status:game:<time>-<code>), up to 200 shown.
- **Slowest response** is how long the server was held up before it could answer (event-loop delay). Under 100 ms is not noticeable.
- **Thresholds:**
  - Busy: memory 60%, processor 60% or response 300 ms
  - Strained: memory 80%, processor 85% or response 1 second
- Only the admin sees it.

Checks
- **New:** 9 checks. A battle with 30 players is recorded with:
  - 30 of 30 players
  - memory, processor, response and games at once
  - the host's name
  - ended and saved
  - admin only
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 14, 8, 14 and 5.
- **In a browser:** the card shows with no page errors and fits a phone screen.

## 2026.12.17.1329 — built locally, not deployed (replaced by 2026.12.17.1722)

Simpler host requests
- **One form, after Microsoft sign-in.** The /request link sends people to sign in first. The form without sign-in is gone, along with its private status keys and the old "the admin will send a link to choose your password" wording.
  - **The form asks only:** what you want to run, from which day, for how long (1 day, 1 week, 1 month), and an optional note. Type is no longer asked.
  - **"Ask for more time"** uses the same form: from which day, how long, and an optional reason.
- **The requester sees** each request's status (Waiting, Approved until <date>, A host will run it, Not approved) and the admin's note, with Withdraw while it waits. The steps timeline, message thread and replies are gone.
- **The admin's Host requests is one page:**
  - **Waiting** at the top. Each request shows the dates (from, and the last day) to adjust, an optional note, and **Approve**, **Assign to a host** (kept) or **Decline**. "Ask for more information" is gone.
  - **Hosting for a limited time,** each with **Extend** (a new last day) and **End now**.
  - **Past requests and ended access,** folded away below.
  - **The account is made from the work email.** There is no Host ID field.
- **When time-limited access ends,** what the person made stays theirs. It is hidden from them while they have no access (the admin still sees everything), and theirs again as soon as they are approved or extended.
  - Before, it moved to the admin and had to be given back by hand. "Give back" is gone.
  - **Older requests and earlier handovers** stay as they were.
- **Server:**
  - the public request route answers 410 "Sign in with Microsoft"
  - reply, ask-for-information and give-back routes are removed
  - no Host ID or set-password link on approval

Checks
- **New:** 14 checks. They cover:
  - no request without sign-in
  - the short form and its dates
  - no reply or ask-for-information
  - the admin list
  - approval making the account
  - limited hosting
  - a quiz they make staying theirs after access ends
  - no give-back
  - their quiz back when access is given again
  - assign still working
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 8, 14 and 5.
- **In a browser:** /request without sign-in goes to Microsoft sign-in. The form and status, and the admin page, show no page errors.

## 2026.12.17.1149 — deployed (on top of a server.js edit made directly on GitHub at 11:47 with the same fix)

Fix: Bad Gateway on pages and API calls
- **What went wrong (since 2026.12.16-1500):** the server keeps each sign-in session in memory for 15 seconds, and kept it as a text copy (JSON). That turned the session's "last modified" date into text.
  - **Ten minutes after a session was made,** the session store reads that date to keep the session alive (touchAfter). It failed with "session.lastModified.getTime is not a function", and the answer never finished. Azure showed it as **Bad Gateway**.
  - **The Azure log stream** shown on 17 Dec confirmed it.
- **Fix:** the copy keeps dates as dates (structuredClone). Keeping a session alive can also no longer stop an answer: if it fails, it is logged as "[session] touch" and the answer still goes out.
- **The tests now use the real session store** (connect-mongo) on the test database, as on Azure, so this kind of fault is caught here. The local test database learned $or and $exists for it. With the old code they reproduce the error; with the fix there is none.

Checks
- **All pass:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 13, 8, 14 and 5. No session errors in the server log.

## 2026.12.16.1425 — deployed

System status (admin)
- **New: Menu → System status (🩺).** It shows whether the site is healthy and how much storage it uses. Refresh reads it again.
  - **Tiles:** green, amber or red for:
    - the site (up, and for how long)
    - the database (answering, in ms)
    - database storage and pictures and music (% of the limit)
    - memory (% of the plan's)
    - errors in the last hour
    - live games, players and connections
  - **Database (MongoDB Atlas):**
    - **Size used** (data plus indexes) against the limit, with a bar.
    - **A table by kind of record**, such as accounts, sessions, people, question banks and logs, with records and size.
    - **Each collection** (quizzes, results, attempts and so on).
  - **Pictures and music (App Service disk):** size and number of files of each, against the limit, and the disk's free space where the disk reports it.
  - **Storage over time:** a chart of database and file storage. A point is kept every hour for 90 days (status:snap:...).
  - **Server:**
    - up time, and memory against the plan
    - processor load and cores
    - live games, players and connections
    - database response, errors in the last hour, and the Node.js version
  - **Limits:** the database limit (an Atlas tier list: M0 512 MB, M2, M5, M10, M20, or any number), file storage (default 10240 MB for B1) and memory (default 1792 MB for B1).
- **Teams warnings:**
  - **When:** storage passes 80%, the database stops answering, or there are more than 20 errors in an hour.
  - **Where:** the admin's Teams alerts channel, with an "Open System status" button, at most once a day for each problem.
  - **Switch:** a new switch in Menu → Teams alerts, "System warnings", on by default (also for settings saved before it existed).
- **Not shown:** Azure's own figures (plan-wide CPU, requests, billing) need IT to give the app a Reader role. They are not shown.

Checks
- **New:** 13 checks. They cover:
  - admin only
  - the tiles
  - database size, kinds and collections
  - pictures and music
  - no % until a limit is set
  - limits checked and saved
  - the % shown
  - a Teams warning when the database passes 80%, and not sent twice in a day
  - the trend snapshot
  - a red tile
- **All other checks pass again:** 31, 28, 13, 24, 26, 4, 10, 28, 3, 8, 14 and 5.
- **In a browser:** the page as admin, with no page errors.

## 2026.12.16.1413 — deployed

Correct build time, a new number format, and a fix to the deploy file
- **Build numbers now use the format YYYY.MM.DD.HHMM** (this one: 2026.12.16.1413), taken from the clock in IST when the build is packaged.
  - **Why the change:** with dots all the way, it sorts after every older number. That includes today's mislabelled 2026.12.16-1615, so the deploy file accepts it now.
  - **The footer** shows the real time: "Live build 2026.12.16.1413 · 16 Dec 2026, 2:13 pm IST".
- **Deploy to Azure.bat now offers the build you downloaded last,** whatever its number. Before, it took the highest number, which is how a mislabelled build could block a correct one.
  - **It shows** both numbers (the build in Downloads and the one in the folder).
  - **A lower number** gets a warning before you type Y.
  - **It still stops** if the build is the same as on GitHub.
- **The site is the same as 2026.12.16-1615.** No other change.

## 2026.12.16-1410 — not deployed (the deploy file refused it: its number was lower than the mislabelled 1615)

Correct build number and time
- **Same as 2026.12.16-1615,** with the right build number and time in the footer.
- **Today's labels ran ahead of the real time.** Builds 1500, 1530, 1600 and 1615 were typed by hand and given times later than when they were made; 1615 was made at about 2:05 pm. From this build on, the number and time come from the clock (IST) when the build is packaged.
- **No change to the site.**

## 2026.12.16-1615 — deployed (its label was ahead of the real time: it was built at about 2:05 pm)

Link old players removed (the linking is done)
- **Menu → Link old players is removed,** with its page, styles and admin routes. The admin finished linking on 16 Dec 2026.
- **The links themselves stay** (alias:... records) and keep working. My results and every Dashboard still count a linked old name as that person.
- **There is no Undo any more.** A wrong link would need a change by hand.
- **Includes 2026.12.16-1600:** the delete section removed from Backup.

Checks
- **Rewritten:** 4 linking checks. They confirm the routes are gone, and that a linked old game still shows in My results, its answers open, and a Dashboard counts it as the person.
- **All other checks pass again.**
- **In a browser:** every menu item was opened as admin, host, L&D coordinator and L&D lead, with no page errors.

## 2026.12.16-1600 — built locally, not deployed (replaced by the build above before deploying)

The one-time clean-up is done
- **"Delete old data of retired features" is removed** from Menu → Backup, with its server routes. The admin deleted that data on 16 Dec 2026 with build 2026.12.16-1530.
- **Backup page wording:** it now describes only what is there: the full backup, a readable Excel of Quiz Battle, Knowledge Test and Self Assessment results, and pictures and music.
- **Nothing else changed.**

Checks
- **New:** 3 checks (the delete routes are gone; the backups still download).
- **All other checks pass again:** 31, 28, 13, 24, 26, 14, 10, 28, 8, 14 and 5.
- **In a browser:** the Backup page shows the three downloads only, with no page errors.

## 2026.12.16-1530 — deployed (the old Crossroads, Panel, Courses and Team insights data was deleted with it)

Delete the old data of retired features for good
- **Menu → Backup** has a new last section, **"🧹 Delete old data of retired features"**.
  - **It lists** what is still stored: Crossroads (checks, launches, answers, Jury), Panel, Courses (courses, questions, progress, issues), course test attempts and Team insights reports, with a count of each.
  - **To delete:** type **DELETE** to switch on **Delete for good**. The page says plainly that this cannot be undone, and to download the backups first.
  - **When nothing is left,** it says so.
- **What is deleted:** every record whose key starts with ct:, panel:, ld: or dash:insights:, and the test attempts of courses (qb:attempt with source "course").
- **What is kept:**
  - quizzes, Quiz Battle results, Knowledge Tests and Self Assessments with their attempts
  - groups, hosts, dashboards and settings
  - host requests of the old "Crossroads" type: they are requests, not Crossroads data
- **A note of who deleted it and when** is kept (log:retired-deleted:<time>), and the server log records it too.
- **Only the admin** can see or use it.

Checks
- **New:** 9 checks. They cover:
  - admin only
  - the counts
  - DELETE must be typed
  - everything listed is deleted and nothing is left
  - the backup no longer has Crossroads or Courses sheets
  - Knowledge Test, Self Assessment and Quiz Battle results are kept
- **All other checks pass again:** 31, 28, 13, 24, 26, 14, 10, 28, 8, 14 and 5.
- **In a browser:** the section with its counts, deleting, and the "None left" message afterwards. No page errors.

## 2026.12.16-1500 — deployed

Lighter and faster, a Backup page, and unused features retired
- **Why only 3 could join:** the Azure Free plan allows 5 live connections. The host screen and the board took 2. On Basic B1 the limit is about 350 per server. DEPLOY.md lists the Azure settings to keep: Web sockets On, Always On On, Instance count 1.
- **Capacity test (local, before and after):** 50, 150 and 250 signed-in players each joined one Quiz Battle and answered 5 questions.
  - **Joining and answering:** every player joined and every answer was accepted.
  - **Speed:** answers were acknowledged in about 1 ms (11 ms at worst). A new question reached all 250 players within 10 ms.
  - **Memory:** about 115 MB.
  - **Caveat:** Azure adds network and database time, and B1 has one core, but there is a wide margin.
- **Smaller downloads:**
  - **Compression:** pages, scripts, styles and API answers are compressed.
  - **Host page:** 720 KB before, 124 KB now.
  - **Player page:** 217 KB before, 39 KB now.
  - **Caching:** scripts and styles carry the build number (?v=), so browsers keep them until the next deploy. Pages are always checked.
  - **On demand:** the Dashboard script loads only when opened. The test player loads only for a Knowledge Test or Self Assessment.
  - **Removed:** the retired features' scripts and about 30 KB of their styles.
- **Smoother during a game:**
  - **Timer updates:** the player's timer and counters update 4 times a second (was about 7). Nothing updates while the page is in the background.
  - **Background shapes:** the moving shapes are switched off while a game or test is being played.
- **Lighter server work:**
  - **Sign-ins are remembered briefly:** 15 seconds for the session, 20 seconds for the account. Any change forgets them at once.
  - **Plain files skip the session:** scripts, styles, pictures and fonts no longer read the sign-in session from the database.
- **Menu → Backup (admin)**, with three downloads:
  - the full backup (.ndjson, every record)
  - a readable Excel file: Quiz Battles, Tests and Self Assessments, plus every Crossroads and Courses record, one sheet each
  - every picture and music file (.zip)
- **Retired:**
  - **Removed from the site:** Crossroads (checks, launches, Jury, Panel, the Crossroads type on Request to host, its Teams alert and My results tab), L&D Courses (builder, approval, pilot testers, certificates, its Teams alert and My results tab), Dashboard Team insights, and the race track on the board.
  - **Old links:** 7-character Crossroads codes and course links say the feature is retired.
  - **Old data:** stays untouched in the database, and is in the Backup downloads.
- **L&D roles now work on Knowledge Tests:**
  - **Coordinator:** sees Knowledge Tests, Results (Knowledge Tests) and Groups.
  - **Lead:** also sees and manages every coordinator's banks, tests and results, and can tell people in Teams about them.
  - **Approval:** none.
- **Passwords only for the admin:**
  - **Removed:** host passwords, set-password links, "Change password" for hosts, and passwords on new accounts (a work email is required).
  - **Kept:** the admin's backup password ("Change backup password").

Checks
- **New:** 28 checks. They cover:
  - compression and caching headers
  - removed files and API routes
  - retired codes
  - passwords
  - all three backup downloads, and who may download
- **Updated:** the request, alert and L&D checks for the retired features.
- **All pass:** 31, 28, 13, 24, 26, 14, 10, 28, 8, 14 and 5.
- **In a browser:** every menu item was opened as admin, host, L&D coordinator and L&D lead, with no page errors. The Excel backup downloads. The coordinator's pages make no refused calls.

## 2026.12.16-1200 — built locally, not deployed (replaced by the build above before deploying)

Departments from Entra ID in Groups
- **The department and job title are read from Entra ID at Microsoft sign-in.** They come from Microsoft Graph /me, which the sign-in's User.Read permission already allows, so IT changes nothing. If Graph does not answer within 4 seconds, sign-in goes on without it. A sign-in without a department keeps the last one known.
- **Groups → Edit group → "🏢 From Entra ID departments":**
  - **Add everyone from a department** puts its people into the table in one go. The list shows each department with how many people.
  - **Keep this group in step with "<department>":**
    - **Joining:** people from that department are added when they sign in.
    - **Leaving:** people Entra ID shows in another department are taken out.
    - **Saving:** keeps everyone known in the department, plus anyone added by hand whose department is not known.
    - **No rows needed:** such a group needs no typed rows.
  - **The group list** shows "🏢 in step with <department>".
- **The Department column fills itself in** for people in any group when they sign in. Nobody is added or removed from ordinary groups.
- **Limit:** only people who have signed in with Microsoft at least once are known.
  - **People already signed in:** their department arrives the next time they sign in with Microsoft (not when the browser just remembers them).
  - **Whole departments from the directory,** including people who never signed in, need IT to grant User.Read.All.

Checks
- **New:** 10 checks. They cover:
  - the department list
  - a group in step with a department
  - newcomers joining
  - people who moved leaving
  - a sign-in without a department
  - the Dept column filling in
  - hand-added people kept
  - turning it off
- **All other checks pass again:** 31, 30, 13, 24, 26, 14, 8, 10 and 7.
- **Not run here:** real Microsoft Graph (the local test sign-in passes the department in its place).

## 2026.12.16-1115 — deployed

Link old players
- **New admin page: Menu → Link old players (🔗).** Before Microsoft sign-in, players typed their own names. This page lists every name from past Quiz Battles, Knowledge Tests and Self Assessments that is not tied to a work email.
  - **Each row** shows the name typed, the email typed (or "no email typed"), how many games, and when they last played.
  - **A suggested person:** "same name" when the name, or the part of a personal email before the @, matches exactly one person. "Similar name" when the first name and last initial match.
  - **Link** takes the suggestion, and **Someone else…** searches for any person by name or work email.
  - **Link all exact matches** does the sure ones in one click.
  - **The Linked list** groups the old names under each person, with **Undo** for each.
- **What linking changes:**
  - **My results:** the person sees their old games, ranks and answers.
  - **Dashboards:** every series counts the old and new games as one person.
  - **The old results themselves are not changed.** The links are kept separately (alias:...), so a link can be undone at any time.
- **Not listed:** players who typed a work email, because those games already count for them.

Checks
- **New:** 14 checks. They cover:
  - who can link
  - which names are listed
  - the suggestions
  - linking exact matches
  - old games in My results
  - only work emails accepted
  - one person across old and new games on a Dashboard
  - undo
- **All other checks pass again:** 31, 30, 13, 24, 26, 8, 10 and 7.
- **In a browser:** the page with suggestions and the person search. No page errors.

## 2026.12.16-1030 — built locally, not deployed (replaced by the build above before deploying)

Sharing by Microsoft identity
- **One 🤝 Share window everywhere,** for quizzes, question banks, Crossroads checks and Dashboard series. "Assign" is now called "Share" and shows how many people have it, for example "🤝 Share (3)".
  - **Find people** by typing a name or work email. It searches everyone who has signed in, every account, and everyone in a group. Each person shows their name, email and a badge: Admin, Host, Host until <date>, L&D, or "Not a host yet".
  - **Add by email:** you can type any company email, even for someone who has never signed in.
  - **Add a whole Group.** The group counts as it is at the time: people added to it later get the share too, and people taken out lose it.
  - **"Shared with"** lists everyone with ✕ to remove them.
- **Shares are kept by work email** (and "group:<id>"), not by the old account ids. Anyone outside the company domain is refused.
  - **Not a host yet:** a quiz, bank or Crossroads check shared with someone who is not a host works the moment the admin gives them access, with no need to share again.
  - **Access ends:** it stops while their hosting access is over, and comes back if they get access again.
- **Existing shares changed once, at start-up,** from account ids ("priya.r") to work emails, for quizzes, Crossroads checks, question banks and Dashboard series. An id with no email is kept and still works.
- **Dashboards for anyone at Novintix:**
  - The admin can share a series with any work email or group, including managers who do not host.
  - **Where they find it:** on My results under "📈 Dashboards shared with you", and a Dashboard menu item on the host page.
  - **What they can do:** view the rankings, use the presentation view, read the team insights and download Excel. They cannot change anything, see who else it is shared with, or use any host page.
- **Teams message when something is shared with you:** "Priya R shared a quiz with you" (or a question bank, a Crossroads check, a Dashboard), with an Open button.
  - **Who gets it:** only people newly added, including the people in a newly added group. Saving the same list again sends nothing.
  - It needs the personal-messages workflow (Menu → Teams alerts, section 3). Without it, nothing is sent.
- **Names instead of account ids:** quiz owners, hosts on results, Crossroads owners and decisions, and music "added by" show the person's name.
- **Handing content to another host,** and removing a host, also clear their email from share lists.

Checks
- **New:** 26 checks for sharing. They cover:
  - old ids becoming emails
  - people search, names, and who may search
  - what is kept and what is refused when saving
  - a share working once someone is made a host
  - group shares added and removed
  - a shared host launching the quiz
  - a dashboard viewed by a non-host who cannot change it
  - Teams messages only to newly added people
- **Earlier checks all pass again:** 31, 30, 13, 24, 8, 10 and 7.
- **In a browser:** the share window (search, add by email, badges, group), My results with shared dashboards, and a non-host opening a series. No page errors.

## 2026.12.16-0010 — built locally, not deployed (replaced by the build above before deploying)

Brand colours, chosen answers, and a stylesheet fix
- **"Send request" is in brand navy now (it was black).** So is "Add host" in Manage hosts. In dark mode both are brand orange, like every main button.
- **Off-brand blues replaced with brand colours.** Request cards, status labels, steps, host badges, limited-host avatars, L&D notes, the open final test, and the selected chips on the request form used a bright blue that is not Novintix. They now use the brand navy, blue and soft-blue tokens, so they also follow dark mode.
- **Dark text on orange is brand navy** (it was a near-black) on the admin avatar and on the panel buttons and ranks.
- **A chosen answer no longer looks submitted.** The option was filled orange (green in dark mode, which looked like "correct").
  - **Now:** the option keeps its own colour and gets a thick brand-orange ring (white in dark mode) and a filled ✓.
  - **The Submit button glows gently** until it is pressed, to say the answer is not sent yet.
  - **This is the same** in Quiz Battles, Knowledge Tests, Self Assessments and course tests. Crossroads and panel picks are orange in dark mode too, never green.
- **Stylesheet fix:** the background change in 2026.12.15-2330 had copied part of the stylesheet twice. The old slow settings for the first four shapes won over the new ones. The copy is removed, so all 12 shapes now move at the new speed.
- **Includes everything in 2026.12.15-2355.**

Checks
- **All checks pass:** 31, 30, 13, 24, 8, 10 and 7.
- **In a browser:** a chosen answer in light and dark mode, and the request form. The stylesheet has no repeated rules.

## 2026.12.15-2355 — built locally, not deployed (replaced by the build above before deploying)

Deploy file waits for the real site; Teams buttons use the live address
- **`Deploy to Azure.bat` waited for `http://localhost:3000`.** It took BASE_URL from `.env`, which on that PC is the local address, so it never saw the new build and said it could not tell.
  - It now checks the Quiz Live address on Azure.
  - A `.deploy-url` file, if there is one, comes first. A BASE_URL that is a localhost address is ignored.
- **The buttons in Teams messages** ("Open Quiz Live", "Join now") use the same rule. They no longer point to localhost if the server's BASE_URL is a local one. Otherwise they use the address people open the site with.
- **The app is otherwise the same as 2026.12.15-2340.**
- **This deploy will still wait for localhost once,** because the deploy file that runs is the old one until the new one is unpacked. From the next deploy on, it waits for the live site.

Checks
- **All checks pass:** 31, 30, 13, 24, 8, 10, plus 8 for the alert cards, including the new one that a localhost BASE_URL is replaced by the live address.
- **The deploy file was checked for Windows PowerShell 5.1:** plain characters only and Windows line endings.

## 2026.12.15-2340 — deployed

Background: rounded triangles and bigger shapes
- **Two rounded triangles added**, one soft yellow and one soft blue, so there are now 12 shapes.
  - Their colour follows the light or dark theme, like the other shapes.
- **The shapes added in 2026.12.15-2330 are bigger:**
  - rings 160 and 200 px (were 96 and 150)
  - dots 60 and 42 px (were 26 and 18)
  - rounded square 120 px (was 64)
  - pill 260 by 76 px (was 170 by 48)
- **Phones show 7 shapes,** with the ring and one triangle smaller.
- **Same speed as 2026.12.15-2330.** "Reduce motion" still stops them.
- **Includes everything in 2026.12.15-2330.**

Checks
- **All checks pass again:** 31, 30, 13, 24, 8, 10 and 7.
- **In a browser:** 12 shapes on the home page and the host sign-in page. No sideways scrolling on a phone, text stays readable, and there are no page errors.

## 2026.12.15-2330 — built locally, not deployed (replaced by the build above before deploying)

A livelier background
- **The floating shapes behind the pages went from 4 to 10.** There are soft blocks, two rings, small dots (one in brand orange) and a pill shape.
- **They move in about 4 to 14 seconds instead of 18 to 30.** Their paths are longer and they turn as they go, so the movement can actually be seen. Each starts at a different point, so they never move together.
- **Phones show 6 of them** so small screens stay calm.
- **Anyone who has "reduce motion" turned on** in Windows, Mac or their phone still sees them standing still.
- **Includes everything in 2026.12.15-2315.**

Checks
- **All checks pass again:** 31, 30, 13, 24, 8, 10 and 7.
- **In a browser:** 10 shapes on the home page and the host sign-in page, measured moving within 1.5 seconds. Text stays readable, and there are no page errors.

## 2026.12.15-2315 — built locally, not deployed (replaced by the build above before deploying)

Request to host only for the people who need it
- **The admin and hosts with full access no longer see "Request to host"** in the menu. Opening the /request link takes them to their quizzes with "You already have hosting access."
- **People who still see it:**
  - Hosts whose access is for a time see "My access and requests", to ask for more time.
  - People signed in without hosting access see "My requests".
  - Visitors who are not signed in still get the public request page.
- **Includes everything in 2026.12.15-2045:** Tell people in Teams, My results, Teams alerts, and the data import removed.

Checks
- **All checks pass:** sign-in and roles 31, My results and alerts 30, browser 13, Teams messages 24, pictures 8, requests and L&D 10, alert cards 7.
- **In a browser:** the admin and a full host have no request item, and /request sends them home. A member gets the form.

## 2026.12.15-2045 — built locally, not deployed (replaced by the build above before deploying)

Tell people in Teams when a quiz opens
- **"📣 Tell people in Teams"** button. It is in the battle lobby bar, next to "Copy self-assessment link" on a quiz with Self Assessment on, and as "📣 Teams" on a launched Knowledge Test.
  - **A dialog** lets the host pick the groups (the battle's or test's groups are ticked already), then send either or both of these:
    - **A personal message to each person** in those groups. It comes from the Workflows bot. Someone in two groups gets one message.
    - **A post in each group's linked Teams chat.**
  - **Each message** shows the quiz name, the host, the code and the total time, with a **Join now** button.
  - **The host sees what was sent**, and any failure with its reason. The host can send again (for example as a reminder).
- **Groups → Edit group → "Link a Teams chat to this group":** paste the address from that chat's "Send webhook alerts to a chat" workflow, or the channel's workflow. Groups with a chat show "💬 Teams chat linked".
- **Admin → Teams alerts → "3. Personal messages to players":** the steps to build the one Power Automate flow, its address, "Send me a test message", and "Turn off".
- **Only Teams workflow addresses are accepted.** Only the host who runs the quiz (or the admin) can send for it. Players cannot.
- **Fix:** the group editor showed "null" after the number of people.
- **Includes everything in 2026.12.15-2015:** My results, Teams alerts, and the data import removed.

Checks
- **New:** 24 checks for Teams messages: group chat links, personal messages, the battle, test and Self Assessment paths, duplicates across groups, and who may send.
- **Earlier checks all pass again:** My results and alerts 30, alert cards 7, sign-in and roles 31, browser 13, pictures 8, requests and L&D 10.
- **Looked at in a browser:** group editor, Teams dialog, Teams alerts page. No page errors.
- **Not run here:** real Teams and Power Automate (a local stand-in received the messages).

## 2026.12.15-2015 — built locally, not deployed (replaced by the build above before deploying)

My results for players, Teams alerts for the admin, and the data import removed
- **My results (`/me`):** players sign in with Microsoft and see everything they have done, newest first, with tabs per kind.
  - **Quiz Battles:** rank, points and right answers. "See answers" shows each question, the right answer, the reason, and whether they got it. Other players' answers and emails are never shown. A battle appears once the host saves it (or it is saved automatically).
  - **Knowledge Tests and Self Assessments:** score and "Open report".
  - **Courses:** module quizzes and final tests, pass or not, "Open report", and "Certificate" when passed. Pilot tries are left out.
  - **Crossroads:** submitted checks with "Open report". Drafts are left out.
  - **Links to it:** a "My results" card on the home page, and a line on the end screens of battles, tests, Self Assessments, course tests and Crossroads.
- **Teams alerts (admin menu → Teams alerts):** paste a Teams channel workflow address ("Post to a channel when a webhook request is received"), choose the alerts, and send a test message.
  - **Alerts:** new host requests (and requests for more time), courses sent for approval, retake requests (Knowledge Tests and Self Assessments), and Crossroads join requests. Each card says who, what, and has an "Open" button to the site.
  - **Recently sent** shows the last 30 cards, sent or failed, with the reason.
  - **Only Teams workflow addresses are accepted.** Sending never slows down the person's request. The bell keeps working as before.
  - No mailbox or IT change is needed.
- **Removed:** Menu → Bring in old data, and its server part (the data is already in).
- **Fix:** a Knowledge Test retake request now uses the signed-in Microsoft email, as the other player requests already did.

Checks
- **New:** My results and Teams alerts through the app, 30 checks. Teams cards for course, test retake and Crossroads, 7 checks.
- **Earlier checks all pass again:** sign-in and roles 31, browser 13, pictures 8, requests and L&D 10.
- **Looked at in a browser:** My results on a laptop and a phone (no sideways scrolling), the home page card, and the Teams alerts page. No page errors.
- **Not run here:** a real Teams channel (a local stand-in received the cards), real Microsoft sign-in, and the real database.

## 2026.12.15-1755 — built locally, not deployed (replaced by the build above before deploying)

One-click update and deploy
- **`Deploy to Azure.bat` now also puts the new build in place:**
  - It looks in Downloads for the newest `novintix-quiz-azure-*.zip`, reads its build number, and, if it is newer than the folder's, asks to put it in.
  - It replaces everything in the folder except `.git`, `.env` and `.deploy-url`, then deploys as before.
  - No more deleting and unzipping by hand. Older or same zips are ignored.
- **`DEPLOY.md`** has the one-click steps.
- **Everything from 2026.12.15-1745 is included:** bringing in old Cloudflare data, the hidden backup sign-in (`/host?backup`), the member access gap closed, and secrets blocked from being sent.

Checks
- **The app is unchanged since 2026.12.15-1745.** All its checks pass again: sign-in and roles 31, pictures 8, requests and L&D 10, bringing in data 16, browser 13.
- **Not run here:** the Windows deploy file itself (no Windows in this workspace). It was reviewed line by line for Windows PowerShell 5.1.

## 2026.12.15-1745 — built locally, not deployed (replaced by the build above before deploying)

Bringing in the old Cloudflare data, a closed gap, and a hidden backup sign-in
- **Menu → Bring in old data (admin):** upload the file from the old site's "Download all data".
  - **A preview comes first:** what will be added (quizzes, finished battles, tests and tries, banks, Crossroads, courses, dashboards, groups, pictures, music, host requests), what is already here and kept, and the accounts.
  - **It adds and never wipes or replaces.** This site's version wins. Question bank lists and main banks are merged, so nothing on either side is lost. Running it again adds nothing new.
  - **Accounts:** an old account with an email that has an account here is the same person, and their quizzes, banks, tests, checks and results move to that account. For the others, the admin picks "add as a new account" (it keeps its role; with no email it needs one in Manage hosts) or "same person as …". A clashing id gets "-old".
  - **Never brought in:** old passwords, sign-ins, one-time links and pauses. Everyone here signs in with Microsoft, and the admin sets backup passwords again.
  - **Pictures and music** go to the App Service disk as usual. Large files are fine (up to 400 MB).
- **Security:**
  - **Closed gap:** someone without an account here (a signed-in member) could have taken the controls of a live game with no owner recorded, if they had its host key. Now only admins and hosts with an account can run, see or edit content.
  - **Admin backup sign-in hidden:** it no longer shows on the sign-in page. The admin opens `/host?backup` when Microsoft is down. Five wrong tries pause it for 15 minutes, and every try is recorded.
  - **`Deploy to Azure.bat` will not send secrets:** settings files (`env`, `.env.*`), keys and certificates are taken back out and it stops with a message. The list of changes now shows before you confirm.
  - **`.gitignore`** also covers `env`, `*.pem` and `*.pfx`.

Checks
- **Bringing in data (16),** with a file made by the real old version filled with test data (3 quizzes, accounts with and without email, an id clash, a picture, a bank, a self assessment try):
  - only the admin; a wrong file refused
  - the preview counts, and the preview changes nothing
  - matched by email; added accounts need an email; a clash gets -old; the admin's choice applied
  - the old quiz shows for its owner under their Microsoft account
  - bank lists merged; the picture served from Azure
  - running it again adds nothing; old passwords don't work
- **Sign-in and roles (31), pictures (8), host requests and L&D (10), browser (13):** all pass, including the backup sign-in hidden on `/host`, working at `/host?backup`, and signing in without Microsoft.

## 2026.12.15-1632 — deployed (live on Azure App Service)

The 9 Dec build on Azure, without Cloudflare
- **All features from 1–9 Dec are now in the Azure version:**
  - the new design (left sidebar, motion, watermark, dark mode)
  - host requests with time-limited hosts
  - the master admin backup sign-in
  - L&D courses with the 3-step builder, approvals, pilot testers and certificates
- **Same platform as the 14 Dec Azure build:**
  - Express on Azure App Service (Node.js 24)
  - MongoDB Atlas (same collections, so live quizzes, results, question banks and Crossroads data stay)
  - the GitHub Actions workflow
- **No new Azure settings and no change for IT.** Microsoft sign-in still uses `/auth/redirect`.
- **One Microsoft sign-in for everyone:**
  - **Players** must sign in before joining a live game, test, self assessment, Crossroads check or course. Their name and email come from Microsoft and cannot be typed differently (also enforced on the server).
  - **Hosts, L&D and admins** sign in the same way, and the host page picks up an existing sign-in from another tab.
  - What each person may do comes from **Menu → Manage hosts** (host, L&D coordinator, L&D lead, admin, time-limited host).
  - **Signing out** of the host page also ends the Microsoft session on that browser.
- **Accounts move over by themselves at start-up:**
  - active admins and hosts from the old `roles` collection (once)
  - `INITIAL_ADMIN_EMAIL` always has an admin account
  - accounts the 14 Dec build had copied are found by email
- **Admin backup password:** the admin sets it in Manage hosts. It works when Microsoft sign-in is down (5 wrong tries = 15-minute pause, every try logged). Hosts cannot use passwords while Microsoft sign-in is on.
- **Storage:** listing now supports order, limits and the whole store, so the data export includes every collection. Pictures and music stay on the App Service disk (`UPLOAD_DIR`).
- **Removed:** Cloudflare (`wrangler.toml`, the Worker entry, `Deploy to Cloudflare.bat`, `Change host PIN.bat`), and the old role API (`/api/admin/roles`), replaced by Manage hosts.
- **New:**
  - `Deploy to Azure.bat` (+ `scripts/deploy.ps1`): checks the build number is new, sends to GitHub `main`, waits for the live build
  - `DEPLOY.md`
  - `.env.example`
  - `src/accounts.js`
- **AI:** optional Azure OpenAI (`AZURE_OPENAI_*`). Without it, the built-in text reports are used, as before.

Checks (run against a MongoDB stand-in that stores data through the real BSON serializer; Microsoft sign-in simulated by a local-only test sign-in)
- **Sign-in and roles (31):**
  - pages and API need sign-in; the host page opens for the backup
  - the app's Microsoft button goes to the server sign-in
  - the initial admin, moved hosts and older accounts are recognised; members are not hosts
  - typed name and email are replaced by the Microsoft ones (a second try with another email is refused)
  - backup password sign-in works without Microsoft; hosts can't use passwords
  - the export includes everything
  - signing out ends the session
- **Browser (10):**
  - host page signed in; a new tab picks up the sign-in
  - a live game: two signed-in players join with locked Microsoft name and email (a changed name is ignored), the board opens, the question reaches players
  - not signed in → sent to sign in
  - host sign-in page and request page open
  - no page errors
- **Pictures (8):** uploaded, kept on disk, returned byte for byte; identity applied on all player start paths.
- **Host requests and L&D (10):** a member asks, the admin approves, and they become a time-limited host with no password link. An L&D lead creates a course with its code from the title and is kept to courses.
- **Not run here:** a real Microsoft sign-in and a real MongoDB Atlas (no access from this workspace), and `Deploy to Azure.bat` on Windows. Check the first deploy on the live site.

## 2026.12.14-1717 — deployed (live on Azure App Service until the build above)

Migrated from Cloudflare Workers / Durable Objects to **Azure App Service (Node.js 24 LTS)** with **Microsoft Entra ID** authentication and **MongoDB Atlas** storage
- **Hosting & Real-Time Engine (`server.js`, `src/worker.js`):** Ported the Durable Object `Hub` to an Express + `ws` server on Azure App Service with `trust proxy`, HSTS/CSP security headers (allowing Microsoft Teams stage embedding), and WebSocket origin verification.
- **Microsoft Entra ID SSO (`src/auth.js`, `public/host.js`, `public/play.js`, `public/index.html`):** Replaced static `HOST_PIN` and password accounts with single-tenant Entra ID Authorization Code + PKCE sign-in. Verifies the organization's `tid` claim, blocks external B2B guests (`#EXT#`), regenerates sessions on login, and enforces verified organizational name and email server-side across all live games, Knowledge Tests, Self Assessments, and Crossroads checks.
- **Role Management (`server.js`, `public/host.js`):** Admin users grant or revoke `admin` and `host` roles by organizational email in **Manage hosts** (synced to MongoDB `roles` and checked live on every API and WebSocket call).
- **MongoDB Atlas & Persistent Media (`src/db.js`, `src/mongo-store.js`):** Replaced Durable Object SQLite storage with a prefix-routed MongoDB adapter storing flattened documents in dedicated collections (`quizzes`, `results`, `attempts`, `groups`, `questionBanks`, `crossroads`, `dashboards`, `roles`, `sessions`, `kv_store`) under the `quiz_live` database. Uploaded images and audio tracks persist on App Service disk (`/home/uploads`).
- **AI Insights & Feedback:** Uses built-in rule-based report generation automatically when no external AI binding is configured.
- **CI/CD (`.github/workflows/main_quiz-live.yml`):** GitHub Actions runs `npm ci --omit=dev`, bundles production dependencies into `release.zip`, and deploys to Azure App Service on pushes to `main`.

Checks
- Local and Azure App Service verification: `/api/health` returns `200 ok`, unauthenticated requests redirect to Microsoft Entra ID login, legacy password endpoints return `410 Gone`, live WebSocket quiz gameplay syncs across host/player/board screens, and completed game results save into `quiz_live.results` in MongoDB Atlas.

## 2026.12.09-2330 — built locally, not deployed (Cloudflare version; now part of the build above)

Simpler course builder: three steps instead of six tabs
- **Three steps**: 1 · Course and modules, 2 · Questions, 3 · Check and send, each with a Next button. Pilot testers see one "Try the course" view.
- **No Save buttons**: everything saves as you type ("✓ Saved" beside the steps).
- **Step 1**: the title and one row per module (name and SharePoint link). The course code is made from the title. Code, category, description, colour, minutes and module quizzes sit under "More details".
- **SharePoint links are optional for now**: a module without one shows an amber "Link to add" tag, and step 3 lists a reminder that does not stop sending or approval. A link that is entered must start with https://.
- **Step 2**: questions grouped by module, with a count on each (amber "No questions yet" when empty). Quick add right inside the module: the question, 2–6 answers with a circle for the right one, or True/False. Edit ✎ and delete ✕ per question. "Open the full editor" keeps Excel upload and every question type.
- **Step 3**: the test settings in one sentence ("Each try: 6 questions picked at random from 6 · pass mark 70% · unlimited tries · default certificate · never expires") with Change to open them. "▶ Try it yourself" starts the final test straight away, without marking modules. Then the checks and Send for approval (or Approve and publish for the L&D lead). Pilot testers, reported problems, question check and history are under Advanced.
- New courses draw up to 10 questions at random (all of them while the bank is smaller), and have no time limit per question.
- The bell's "waiting for approval" opens step 3.

Checks
- API (72): includes code from title, module ids kept, missing links are a warning not an error, https rule, quick try skips module marks while the normal final test still needs them, sending without links. Fixed a test that depended on question order.
- Screens (32): steps, autosave, "Link to add" only on modules without a link, quick add (multiple choice and true/false), full editor and back, one-sentence settings, try it yourself to a TEST certificate, pilot tester, report a problem, preview, send, tester view, lead approves from the bell, phone without sideways scroll. Host requests (58) and public requests (17) still pass. Dark mode and phone screenshots checked.

## 2026.12.09-2230 — built locally, not deployed

Ask to host without signing in; sign in with work email; moving background on every page
- **Request to host needs no sign-in** (`/request`, the home page card, the sign-in page link): name and work email (company domain only), then the same short form. Requests sent from that browser are listed there with their progress, the admin's questions and a reply box; each has a private link to open it elsewhere. At most 3 open requests per email.
- **Sign in with work email** and password (the account ID still works, for the admin and anyone without an email linked).
- **Choose-your-own password links** (until Microsoft sign-in is on): approving a request from someone new, or adding a host without a password, shows the admin a one-time link to send them (Teams or email); it opens a "Choose your password" page and signs them in. Works once, for 7 days; a new link replaces the old one. Manage hosts → a person's ⋯ → "Link to choose a password" for new hosts or forgotten passwords.
- **Moving background shapes on every page** (host app, player, panel, jury, requests, sign-in), not only the home page; the big page-level cards are frosted glass so the shapes show softly through. Reduced-motion settings respected.

Checks
- API (17): public request and its link, wrong link refused, ask-and-reply by link, approval link, set password once, sign in by email, add-host link, reset link replaces the old one.
- Screens: request without sign-in, approval link pop-up, requester's approved card (17); L&D (20), host screen (22), bell (12), all question types (31), Crossroads (25): all pass.

## 2026.12.09-2100 — built locally, not deployed

New look, phase 4: reports and certificates
- **One shared look for every printable page** (`public/report.css`): brand fonts, a deep-navy header band with the Novintix logo and the amber-to-blue line, rounded cards and tables, prints in colour on A4 with the buttons hidden.
- **Player reports** (Knowledge Test, Self Assessment, course tries, Quiz Battle): new header band with the quiz and date, a score ring (green, amber or red by score; the rank for a Quiz Battle) and a clear headline; the question table and AI feedback below.
- **Host quiz report**: header band, stat cards with the amber strip and big numbers, section titles with an amber rule; the old teal colours replaced with brand navy.
- **Crossroads personal report**: header band added; Crossroads insights, team insights and dashboard leader pages get the new fonts, the glowing header band and the gradient line.
- **Certificates**: brand fonts (Space Grotesk title, Inter text) with the course colour.

Checks
- Screenshots: Self Assessment report, host quiz report, Crossroads report, team insights, certificate.
- Regression: personal feedback (20), team insights (22), Crossroads (25), L&D courses (20), all question types (31): all pass.

## 2026.12.09-2000 — built locally, not deployed

New look, phase 3: the player and the big screen
- **Player** (phones and laptops): soft background glow; join card with the colour strip; sticky frosted top bar; headings in the new font; answer tiles with rounder corners that slide in one after another and lift on hover; timer bar with a gradient glow (navy in light, amber in dark, red when low); Correct / Not quite cards pop in with a green or red strip; game code and big numbers in gradient type; leaderboard rows slide in, with gold, silver and bronze rank badges.
- **Big screen board**: glowing background with a slowly drifting shape; cards with the navy-blue-amber strip; frosted stat chips; join code in gradient type; the question now fills the whole screen with large answer tiles that slide in (it used to fill only the top half); bigger answer text; a glow on the countdown ring.
- Panel and jury pages pick up the new colours, fonts and buttons.
- All motion is off for people who ask their device for reduced motion.

Checks
- Screenshots of the player (join, lobby, question, result, leaderboard, final) on a phone in light and dark, and the board (lobby, question, reveal, leaderboard, final) in light and dark: no sideways scroll, no page errors.
- Regression: board (3), all question types (31), panel (33), personal feedback (20), Crossroads (25), L&D courses (20), host screen (22), music (8): all pass.

## 2026.12.09-1900 — built locally, not deployed

New look, phase 2: the host app
- **Left side bar** on wide screens (1080 px and up): every page grouped (Quizzes, Results, Setup, Admin, Account), the open page highlighted with an amber marker, and your name, role and Sign out at the foot. It hides during a live game so the game keeps the full width. Narrow screens keep the Menu button and its drawer (same items, same look). L&D accounts see only Courses.
- Page titles in the new heading font; content centred up to 1240 px beside the side bar.
- **Quiz library**: filters in one tinted toolbar; a quiet Select all line; new cards (colour strip, lift on hover, Host battle with Edit and Assign in one row, Self Assessment in a footer).
- **Shared parts on every host page**: segmented tabs and view switches, green switches, tables with a tinted header and row hover, list rows that lift on hover, pop-up windows with a blurred backdrop and a soft pop-in, badges in the new colours, a bell that tilts on hover. All motion respects reduced motion.
- Dark mode throughout: deep-ocean surfaces, amber for chosen tabs and main buttons.

Checks
- Screenshots of all ten side-bar pages in light and dark at 1440 px, and the phone menu: no sideways scroll, no page errors.
- Regression (tests updated for the side bar, which replaces the Menu button on wide screens): host screen (22), bell (12), all question types (31), Crossroads (25), dashboard (13), personal feedback (20), music (8), L&D courses (16+), host requests (10+), panel (33): all pass.

## 2026.12.09-1730 — built locally, not deployed

New look, phase 1: design system, home page and sign-in (option B "clean future", with a deep-ocean dark mode)
- **Design system** (`styles.css`): brand palette kept (Ocean Depth navy, Amber); new light background #F4F7F9 and a deep-ocean dark mode (#071A24 navy surfaces, amber as the main button colour) that follows Teams or the device; Teams high contrast kept.
- **Fonts stored with the app** (`/fonts`, SIL Open Font License): Space Grotesk for headings, Inter for text.
- Softer corners, layered shadows, clearer focus rings, inputs and buttons with hover lift; frosted sticky header with an amber line; the logo sits on a small white plate in dark mode so its colours stay exact.
- **Subtle motion**: pages fade up as they draw, buttons lift on hover, toasts slide in, soft shapes drift slowly behind the home and sign-in pages. Turned off for people who ask their device for reduced motion.
- **Home page**: "Learn. Play. Prove it." hero, the kinds of contest as chips, three cards (Join a quiz, I'm the host, Want to host?) with icons.
- **Sign-in page**: intro on the left, the sign-in card on the right (stacked on phones); the request sign-in has its own heading; links between host sign-in and Request to host.
- **Novintix watermark kept on every page**, now also on the home page (which also gets the copyright line and build label). In dark mode the watermark is a pale version of the logo so it still shows.
- Every other page picks up the new colours and fonts; their own redesign (with the left sidebar) is phase 2.

Checks
- Screenshots in light and dark, desktop and phone: home, sign-in, request sign-in, host quiz library, player page; no sideways scroll, no page errors.
- Regression: host requests (16), L&D courses (20), host screen (22), bell (12), all question types (31): all pass.

## 2026.12.09-1600 — built locally, not deployed

Request to host and Manage hosts redesigned
- **Request form: 4 questions** instead of 11: what they want to run, type (chips), when (a date plus 1 day, 1 week or 1 month of host access), and an optional note. Name, email and department come from the sign-in.
- **Request cards**: a Sent → Reviewed → Decision progress line; the admin's question shown with an answer box; the admin's last note; all messages folded away; Withdraw.
- **Where to find it**: a third card on the home page ("Want to host?"), a "Request to host a contest" button on the sign-in page, and the short link **/request** (Host requests shows it with a Copy button). People without host access land on the form after signing in.
- **Lighter look** (as in the mockup you liked): white cards, outlined chips that turn blue when chosen, a dark Send button; Manage hosts has search, filters and Add host in one bar inside the card, the role or access date as a badge next to the name, and the status on the right.
- **Manage hosts**: one compact row per account (name, email, role, status or last sign-in); search; filters (Hosts, L&D, Time-limited, No email linked); **Add a person** opens a small window; a row's ⋯ opens its email, role, password and delete; the master admin row holds the backup password and the backup sign-in log. A red bar warns when accounts have no email linked while Microsoft sign-in is off.

Checks
- Screens (host requests, 18 checks; L&D, 20 checks): home card, /request, short form, ask-and-answer, approval, access list, compact Manage hosts with the admin row open, phone width; no page errors.
- API (58 + 63 checks) on a clean server; bell, host screen and all question types still pass.

## 2026.12.09-1500 — built locally, not deployed

L&D courses, step 1: roles, course creation, course testing, approval by the L&D lead
- **Roles** (Manage hosts → "What they do"): Host, **L&D coordinator**, **L&D lead**. L&D accounts work on courses only. Coordinators see their own courses (and ones they test); the lead and the admin see all.
- **Courses** page: search, filters (drafts, waiting, live, archived), filter by coordinator for the lead, "Waiting for your approval" for the lead, **Default certificate** (lead).
- A course in six tabs:
  1. **Details and modules**: title, code, category, description, cover colour; modules with SharePoint or website link, minutes, module quiz on/off, reorder, Test link.
  2. **Questions**: the same question editor and Excel upload as question banks; each question has a module and is used in the final test, the module quiz, or both.
  3. **Final test** (Knowledge Test style): random from the bank, a set number per module, or every question; pass mark (default 70%), tries (unlimited by default), time per question, total time.
  4. **Certificate and validity**: default or own wording ({name}, {course}, {score}, {date}), preview; never expires, repeat every N months, or due every year by a date (COBEC, ABAC, D&I).
  5. **Testing**: the owner, the lead and pilot testers (L&D people only) take module quizzes and the final test in the player; "Mark complete (test)" stands in for SharePoint; a new final try needs the course reviewed again; certificates say TEST — NOT VALID; review questions; **Report a problem** on modules and questions; all test runs; **Question check** (right rate, most picked wrong answer, flags); Clear test data.
  6. **Publish**: checks before going live (errors and warnings), **Send for approval** with a note, Withdraw; the lead **Approves and publishes** (optionally clearing test runs) or **Returns with a note**; move the course to another coordinator; history.
- **Preview as learner**, **Duplicate** (next year's version), Archive, Delete (drafts).
- Bell: the lead sees courses waiting; the coordinator sees returned or approved courses.
- Certificates: A4 landscape page with Save as PDF, score, pass mark, date, valid until, certificate ID.
- Fix: Sign in with Microsoft stored the sign-in with extra quotes, which would have signed people out straight away. Fixed before it was ever used.

Not yet (next steps): enrolling learners, My learning, real certificates, completion from SharePoint, reports, course requests.

Checks
- API (63 checks): roles and limits, editing, questions, checks, module quiz with answers shown, final test with per-module draw, pass and TEST certificate, retake locked until review, try review, problems, question check, submit/return/approve, clear tests, duplicate, archive, move owner, delete, default certificate.
- Screens (20 checks): coordinator builds a course, takes the module quiz and final test in the player, opens the certificate, reports a problem, previews, sends for approval; the lead approves from the bell; admin roles; phone width; no page errors.
- Regression: host requests (58 + 14), bell, host screen, all question types, personal feedback, Crossroads, music, dashboard, panel: all pass.

## 2026.12.09-1230 — built locally, not deployed

Sign in with Microsoft, Request to host, time-limited host access, master admin backup
- **Sign in with Microsoft (Entra ID)**, done by the app itself (works on Cloudflare now and Azure later). Turns on when the secrets `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET` are set; redirect URI `https://<site>/api/auth/entra/callback`. Only the company tenant is accepted. Until then, sign-in works exactly as before.
- With Microsoft sign-in on, **only the admin can use a password** (the master backup). Backup sign-in: 5 wrong passwords pause it for 15 minutes; every try is logged (Manage hosts → Backup sign-ins). Admin password at least 12 characters. The master account cannot be deleted.
- **Manage hosts**: add a host by company email (ID made from the email); link or change the email of existing hosts so they keep their content. Passwords only shown while Microsoft sign-in is off (and never for time-limited hosts).
- **Request to host** (`/host?view=request`, linked from the home page): anyone signed in with Microsoft fills in type, topic, purpose, audience, people, the time they need access, who runs it, help wanted. **My requests** shows status, the admin's notes, replies, Withdraw.
- **Host requests** (admin menu): Approve for a time window (a host account is made from their email), Assign to a host who runs it, Ask for more information, Decline, each with a note. Bell notifications for the admin, the assigned host and the requester.
- **Time-limited access**: the host sees only what they make and cannot be assigned others' content. Access starts and stops by itself; when it ends, their quizzes, Crossroads checks, question banks (with tests and attempts) and results move to the admin. The admin can give items back when approving new access, or from the access list; Extend and End now. Hosts can **Request more time**.
- Deleting a host now moves all their content (not only quizzes) to the admin.
- Local test servers only (`TEST_SIGNIN=1` in wrangler.test.toml, localhost): a test sign-in that stands in for Microsoft. Never on the live site.

Checks
- API (58 checks): test sign-in, linking emails, member limits, request → info → reply → approve, limited host sees only own content, expiry moves quiz and bank to admin, extend request with hand-back, give back, end now, extend after end, assign, upcoming window, decline, admin lockout and log, delete moves content.
- Screens (16 checks, desktop, phone, dark): home link, sign-in with test box, request form, bell, admin requests, approved view, access list, Manage hosts; no page errors.
- Regression: bell, host screen, all question types, panel, personal feedback, Crossroads API and screens, music, dashboard, back buttons, organiser: all pass. (ext-api Challenge checks still use the old scenario format, as before.)
- Not testable here: the real Microsoft sign-in (needs the app registration).

## 2026.12.01-1600 — built locally, not deployed

Azure migration, phase 1: the app runs on Cloudflare and on Node.js (Azure App Service)
- The app is now in `src/hub.js` and does not depend on Cloudflare. `src/worker.js` is a thin Cloudflare entry (Durable Object wrapper); deploying this build to Cloudflare behaves exactly as before.
- Node.js server `server/index.mjs` (`npm start`): pages (same `/host`, `/play`, join links as Cloudflare), API, live connections (WebSockets with keep-alive pings for Azure), the visitor's address from `X-Forwarded-For`.
- `server/store.mjs`: storage with the same behaviour as Cloudflare's (get / put / delete / list by prefix, copies in and out, binary data), kept in memory and written to an append-only file in `DATA_DIR` before each call returns; compacts itself.
- `server/azure-openai.mjs`: Azure OpenAI in place of Workers AI (big deployment for insights, small for personal feedback; JSON-schema replies; usage reported for the daily budget). Without settings, reports are written without AI.
- Admin **data Export** `GET /api/admin/export` (all records as JSON lines, binary as base64; sign-in sessions left out) and **Import** `POST /api/admin/import[?replace=1]` (only when the server runs with `ALLOW_IMPORT=1`).
- `.env.example` with the Node / Azure settings; README section "Running on Node.js / Azure"; `package.json` gets `npm start`, `type: module` and the `ws` library.

Checks
- Cloudflare version after the split: all question types (31), host screen (22), Crossroads (26) pass.
- Data move: 1,719 records exported from the Cloudflare version and imported into Node; exported again from Node: 0 missing, 0 different (pictures included). The existing admin signs in.
- Node store (9 checks): key order, copies, limit/start, deletes, binary data and values after a restart, compaction.
- Azure OpenAI adapter against a simulated endpoint (7 checks).
- 32 test suites run against the Node server: 30 pass in full (470 checks). The 2 others (results-ui, jury-submit) are old tests that create Crossroads challenges in the pre-redesign format; they fail the same way on Cloudflare.
- Load: 150 bot players connected at once to the Node server, no errors, about 130 MB memory.

## 2026.12.01-1215 — built locally, not deployed

Dashboard sound: Music off means silence
- Fix: with Music switched off, the dashboard still played its short sounds: the countdown tick every second of a question, the chime at each leaderboard, and the question-start and time-up sounds. All sounds now follow the Music switch.
- Fix: switching Music off now stops everything at once: the track, a track still loading, and any uploaded sound clip already playing (those could run on to the end before).
- If the dashboard loses its connection it goes quiet (it cannot hear "off" while disconnected) and picks up again with the next update from the server.

Checks
- Music switch test (8 checks): ticks with music on; switched off: no track and no ticks; reveal, leaderboard and the next question stay silent; switched back on: ticks again; lost connection: quiet.
- No-timer (13), live total time (9) and host screen (22) tests pass.

## 2026.11.30-1830 — built locally, not deployed (the 14 Dec Azure build started from this)

Personal AI feedback (Self assessment / Question bank tests and Live quizzes), inside the free AI allowance
- Self assessment / QB report: "✨ Get AI feedback" button. Writes what you did well, what to revise (each missed question: why the right answer is right, using the explanation, and what was mixed up), tips and a closing line. Saved on the attempt; shown in the report (and its PDF) for the person and for hosts who open it.
- Live quiz: "✨ Get AI feedback" on the player's final screen; shown there and included in their "Save as PDF" report. Saved with the game; hosts see "✨ View" in the new "AI feedback" column on the Results page.
- Made only on request (once per person, then reused). No name or email is sent; only the quiz, questions, the person's answers, the correct answers and explanations.
- Model: Google Gemma 4 26B (`@cf/google/gemma-4-26b-a4b-it`), about 15–40 neurons per feedback, falling back to Llama 3.1 8B fp8 fast. Team insights and Crossroads insights keep Llama 3.3 70B.
- Free allowance guard: every AI call (personal, Team insights, Crossroads insights) is counted per day (Cloudflare resets at 00:00 UTC = 5:30 am IST). The app stops calling AI at 9,000 of the free 10,000 neurons and writes the standard feedback instead, saying the allowance is used up until 5:30 am IST. No paid usage.
- Crossroads personal reports are unchanged (no AI feedback).
- New `src/personal-feedback.js`; `runAI` in `src/insights.js` now takes models, a budget store and an estimate.

Checks
- Personal feedback test (20 checks): self-assessment report button, feedback with did well / revise, saved and reused, host sees it; live player gets it on the final screen, it stays after redraws, it is in the PDF report, saved with the result, host "✨ View" on Results.
- Simulated AI (6 checks): small model used, usage counted from tokens, fallback to the second model, no AI call once the day's allowance is nearly used, cap under 10,000.
- Team insights (22), Crossroads (26), all question types (31), host screen (22), QB total time (14) tests pass.

## 2026.11.30-1715 — built locally, not deployed

Crossroads insights: every department included, no "fewer than 5" tag
- The page to circulate (PDF) shows every department in "By department", including those with fewer than 5 submissions (before: left out with "Departments with fewer than 5 submissions are not shown"). No tag or note on small departments.
- AI insights write a note for every department. The dashboard heatmap no longer tags small departments either, and the Dashboard Excel has no Note column.
- Picking a single department in the Department menu still needs 5 submissions for its own breakdown.
- Press Regenerate on existing insights to add notes for the departments that were left out.

Checks
- Crossroads test (26 checks): all departments shown in the heatmap, the AI notes and the page to circulate, with no "fewer than 5" tag. Simulated AI check passes.

## 2026.11.30-1700 — deployed

Crossroads: Save as PDF on personal reports, and AI insights on the dashboard
- Personal Crossroads report (from the player's link and from the Responses tab): "Save as PDF / Print" button, hidden when printing; colours kept in the PDF.
- Dashboard (All departments): "🧠 AI insights" card. Cloudflare Workers AI writes strengths to build on, focus areas (why + action), scenarios to discuss, a constructive note per department and next steps, from the dashboard figures. No names, emails or written reasons are sent; departments under 5 submissions are left out. Without AI, the app writes a plainer version from the same figures and says so.
- Edit wording, Regenerate, Copy as text, and "📄 Page to circulate (PDF)": participation, overall level, principles with level bars, departments of 5+ (heatmap), hot spots and the insights.
- New `src/culture-insights.js`; shared AI call `runAI` in `src/insights.js`. Needs 5+ submissions.
- Fix (Team insights and Crossroads without AI): strengths and focus areas never list the same topic.

Checks
- Crossroads test (26 checks): AI insights card, written without AI locally, department notes only for 5+, page to circulate with figures and insights (small departments left out), edit saved, personal report has Save as PDF and hides it when printing.
- Simulated AI (5 + 7 checks), Team insights test (22 checks) pass.

## 2026.11.30-1600 — built locally, not deployed

Team insights: quizzes saved without per-question figures
- Fix: a quiz whose saved results have no per-question answer counts (e.g. WK-01, played on an older build) had no % right, so its bar and figures were missing. The % right is now worked out from each player's saved answer to each question; if only players' totals are saved, from those. Questions with figures and questions without are combined.
- Chart value labels sit on top of the average and target lines, with a halo, so a line no longer crosses "65%".
- Existing reports keep their old figures: press Regenerate to include WK-01.

Checks
- Old-quiz check (4): no per-question stats → 56% from players' answers; partly missing → combined; totals only → 75%; every quiz has a figure.
- Team insights test (22 checks) passes.

## 2026.11.30-1530 — deployed (WK-01 bar missing)

Team insights: more charts, chosen per report
- Eight charts (SVG, light and dark): % right in each quiz (with average and 70% target), Accuracy through the month (with a 3-quiz average), Participation, Topics ranked (with target), How hard the questions were (donut), % right by question type, Hardest questions: how people answered (right / most common wrong answer / other), Answer speed.
- "📊 Charts" picker on the Team insights page: switch each chart on or off, or "All" / "Essentials". The admin's choice is saved and used on the page to circulate (PDF); hosts with the series can switch charts on their own screen.
- Charts that need data a series does not have are not offered (e.g. trend needs 3+ quizzes, speed needs live quizzes). The question-type chart needs a report generated with this build: press Regenerate on older reports.
- New file `public/insight-charts.js` (shared by the page and the PDF page).

Checks
- Team insights test (22 checks): 8 charts drawn, no broken numbers, one bar per quiz, switching a chart off hides it and is saved, the PDF page has the chosen charts; plus all earlier checks.

## 2026.11.30-1400 — built locally, not deployed

Dashboard: Team insights (written by Cloudflare Workers AI)
- New "🧠 Team insights" on each series: a learning report for the whole team (one department or function) that can be circulated to everyone. It names no individuals.
- The app works out the facts from every quiz in the series: % right overall and per quiz (each quiz = a topic), trend through the month (5+ quizzes), participation, hardest and easiest questions, and common mix-ups (a wrong answer 25%+ of people chose, with the correct answer and the explanation). Self assessments use question categories as topics.
- Cloudflare Workers AI (Llama 3.3 70B, `@cf/meta/llama-3.3-70b-instruct-fp8-fast`) writes: headline, summary, what the team is good at, what to focus on (why + one action), common mix-ups, next steps, closing line. Only group figures and question texts are sent; no names or emails. If the AI is not available, the app writes a plainer report from the same facts and says so.
- Page: headline band, figures, "% right in each quiz" chart, the sections, and the figures behind the report. Admin: Generate / Regenerate, Edit wording (one item per line). Everyone with the series: "Page to circulate (PDF)" and "Copy as text" for email or Teams. Shared hosts can read the report.
- Setup: `wrangler.toml` now has `[ai] binding = "AI"`. Workers AI's free allowance is 10,000 neurons a day; one report uses a small part of it.
- `wrangler.test.toml` is for local tests only (no AI binding) and is not in the package.

Checks
- Team insights test (17 checks): 4 quizzes played, series created, report generated (without AI locally), strength 7 QC Tools, focus CAPA / ISO, common mix-ups from wrong answers, no names, chart, edit, circulation page.
- AI path with simulated replies (7 checks): JSON-schema reply, retry without JSON mode, unreadable reply falls back, no binding message, long replies trimmed, prompt has no host names.
- Dashboard (13) and series sharing (14) tests pass.

## 2026.11.27-1800 — built locally, not deployed

Crossroads dashboard: department heatmap shows every department
- "By department" now lists every department with at least one submission (before: only departments with 5 or more, the rest hidden). Departments under 5 are tagged "fewer than 5", with a note that their levels may show one or two people's answers.
- The heatmap also shows before the whole launch reaches 5 submissions (the rest of the dashboard still waits for 5).
- Dashboard Excel "By department" sheet has a Note column marking small departments.
- Unchanged: picking a single department in the Department menu still needs 5 submissions; personal reports, scoring and running launches are not affected.

Checks
- Crossroads dashboard test (19 checks): 3 departments shown, Maintenance (1 person) tagged and coloured, Production and Quality Assurance not tagged.

## 2026.11.27-1645 — built locally, not deployed

ONE-OFF panel: Ignore made more forgiving, clearer errors
- Ignore / Count again accepts any panel member and team id in the address (encoded), finds the scorecard even if the case or characters differ, and says which member and team it could not find.
- Any unmatched panel request now says which request was not found, and the results page shows the error with its status code.

Checks
- Ignore with names containing dots, dashes, Tamil script and over 40 characters; full panel test passes.

## 2026.11.27-1630 — deployed (Ignore shows "not found" on the live site)

ONE-OFF panel: ignore a panel member's scorecard for a team (conflict of interest)
- On the results page, click a score in the Scoring progress grid (then confirm "Ignore?"), or use "⊘ Ignore" on the scorecard under the team. The scorecard stays saved but is left out of that team's average, rank, criteria heatmap and recommendations. Shown struck through and marked "ignored"; "↺ Count again" (or click the cell again) restores it.
- The panel member is not told; if they edit the scorecard later it stays ignored.
- CSV: the member's column shows "ignored (89)"; the scorecards section has a "Counted in results" column. "Scorecards complete" still counts ignored ones as complete.

Checks
- Panel test: ignoring Karthik's 84 for Gomathi leaves the average at 89 (Priya only), the panel member sees nothing, Count again restores 86.5; all earlier checks pass.

## 2026.11.27-1150 — built locally, not deployed

ONE-OFF panel: adding teams during the event
- Fix: the results page refreshed every 5 seconds and closed the team editor, so a team could not be added while the event ran. The page now pauses refreshing while the team editor is open.
- "+ Add team" in the title band opens the editor; a new row gets the cursor. Rows without a team name are left out on save (with a message).
- Panel members' team list checks for new or changed teams every 10 seconds and shows them without reloading.

Checks
- Panel test (31 checks): add a team mid-event, editor survives the refresh, panel member sees the new team by itself, remove it again; all earlier checks.

## 2026.11.27-1135 — built locally, not deployed

ONE-OFF panel: Present results opens in a new tab
- "📺 Present results ↗" opens the full-screen ranking in its own tab (already signed in, refreshes every 5 seconds); the results page stays open in the first tab. "Close" on the present tab closes it. If the browser blocks the new tab, it shows in the same tab as before.

Checks
- Panel test (26 checks): new tab opens signed in, hides the logo bar, results page stays, Close shuts the tab; all earlier checks.

## 2026.11.27-1125 — built locally, not deployed

ONE-OFF panel: panel member pages redesigned
- Navy title band with the logo on every panel member page (no separate logo bar).
- Join: "Welcome to the panel" with the three steps; waiting page with a spinner until accepted.
- Team list: progress bar ("3 of 5 teams scored"), numbered team cards with time slot, lead, department · project, members and status.
- Scorecard: team band (slot, lead, department, project, members), numbered criteria cards with the weighted score chip, 1–5 buttons (chosen one in navy with an orange ring), recommendation buttons in green / amber / red, and a navy total bar at the bottom with a score meter, "n of 5 rated" and save status.
- Results page no longer redraws while a confirm button (Remove? / Delete…?) is waiting for its second click or while typing.

Checks
- Panel test (23 checks), run twice.

## 2026.11.27-1110 — built locally, not deployed

ONE-OFF panel: results page redesigned with charts
- Title band (navy, scoring open/closed, live) with Copy panel link, Present results, Download CSV, Close/Reopen scoring.
- Headline tiles: teams, panel members (and how many are waiting), scorecards complete with a progress bar, leading team and average.
- Charts: Ranking (bar per team out of 100, a dot for each panel member's score, gold for the leader); Scoring progress (panel member × team grid with each total); Strengths by criterion (heatmap of average ratings 1–5); Recommendations (stacked bar per team).
- Panel members card moves to the top while someone is waiting to be accepted.
- Score sheet in the layout of the consolidated Excel (time slot, team and members, project, each panel member's total, average, rank); feedback per team in cards; link and settings at the bottom.
- Present results: full-screen ranked bar chart with medals (scores can be hidden until the reveal).

Checks
- Panel test (23 checks) passes on the new page.

## 2026.11.27-1040 — built locally, not deployed

ONE-OFF panel: accept, remove or delete panel members
- New panel members wait ("The organiser will accept you in a moment") until accepted on the results page; their page opens the scorecards by itself once accepted.
- Panel members card on /panel: each member with Waiting / Accepted / Removed and how many teams they have scored; Accept, Accept all, Remove (cannot score, scores left out of the results; Restore brings them back) and Delete (member and all their scorecards gone for good, also after accepting).
- Only accepted members count in the ranking, totals and CSV. People who joined before this build count as accepted.
- Results page refreshes every 5 seconds.

Checks
- Panel test (23 checks): waiting screen, accept, removed member blocked and left out, delete an accepted member with a scorecard, plus all earlier checks.

## 2026.11.27-1015 — built locally, not deployed

ONE-OFF: Envisioning Quality 2030 panel evaluation (27 Nov 2026)
- **Panel scorecard** at `/panel?k=…` (link copied from the results page; no sign-in, panel members type their name). Teams from the organisers' Excel (time slot, team and members, project). For each team: the 5 criteria with their weights (Innovation 25, Relevance 20, Feasibility 20, Impact 20, Presentation 15), rating 1–5 with the rating guide, comments per criterion, live weighted total /100, strongest aspect, area for improvement, overall comments, recommendation. Saves as they go; "Save and next team" checks every criterion is rated and a recommendation chosen. The same name on another device continues.
- **Results dashboard** at `/panel` (signed-in admin or host): panel link, ranking by average of complete scorecards with each panel member's total and the recommendations, average rating per criterion and every scorecard with feedback per team, Present ranking (full screen, averages can be hidden), CSV download (ranking + all scorecards), close/reopen scoring, new link, edit the team list, delete one scorecard, Clear all scores (admin) to start fresh after trying it.
- Kept separate so it can be removed: `src/panel.js`, `public/panel.html`, `public/panel.js` and the lines marked "ONE-OFF panel" in `src/worker.js`; data under `panel:` keys. Not in any menu.

Checks
- Panel test (16 checks): sign-in, link, 5 teams, missing ratings flagged, totals (5,4,4,5,4 = 89/100), progress, continue on another device, ranking and per-member totals, feedback, closed scoring is read-only, Present mode, CSV contents, Clear all scores, no page errors.

## 2026.11.26-1800 — built locally, not deployed

Live dashboard (meeting / projector screen) redesign, QR code fixed
- **QR code always shows**: it was loaded from an outside website (cdnjs), which can be blocked on office networks or in Teams. The QR maker is now part of the app (`public/qr.js`, MIT licence).
- **Uses the whole screen**: no logo bar or footer; a slim top strip with the logo, title, players, question, game clock and code. Text grows with the screen size, so it reads from the back of the room.
- **Lobby**: big game code, QR code and join link on the left; "N players joined", question count / total time, start countdown and all names on the right. No empty standings box.
- **Question**: full width, no standings beside it; large question and answer tiles, big timer ring, answered count with a progress bar.
- **Reveal**: the correct tile is highlighted with a tick, the others faded; each tile shows how many picked it and the %; % right, correct answers, average time and fastest player; top 5 on the side.
- **Leaderboard**: one list (top 10, two columns). Players on 0 show "–" instead of a shared rank. The race track still replaces it when switched on.
- **Final results**: podium only for players who scored, then places up to 10, and a "% correct by question" chart with a labelled bar per question (Q1, Q2…).
- Music, race track, Teams stage and dark mode work as before. Players' and host screens unchanged.

Checks
- Dashboard screenshots at 1920×1080 and 1280×720, light and dark, podium and race track: QR drawn, no sideways scroll, no page errors.
- Host screen (22), live total-time (9), total-time UI (15) and no-timer (13) tests pass.

## 2026.11.26-1730 — built locally, not deployed

Host lobby: removed the separate game code card
- The game code is already in the control bar and Copy join link is next to the switches, so the big code card with the join link is gone. The question count, total time and start time now sit under "N players joined".

Checks
- Host screen test (22 checks) and live total-time test pass.

## 2026.11.26-1725 — built locally, not deployed

Host live screen: Share tab removed
- Copy join link, Open dashboard (and Share to stage inside a meeting) now sit in the control bar next to the Music and Race track switches. Report (PDF) and Results CSV appear there when the quiz ends.
- The side panel has two tabs: Players and Settings. The lobby shows the join link under the game code.

Checks
- Host screen test (22 checks) passes: two tabs, each link and button appears once, report and CSV in the bar at the end.

## 2026.11.26-1715 — built locally, not deployed

Host live screen: quick switches in the control bar, links in one place
- Control bar now has **👥 Select groups** (lobby only; opens a popup with the groups, who can join and Apply), and **♪ Music on/off** and **🏁 Race track on/off** switches. Editing music, race theme, total time and start time stays in the Settings tab.
- Join link, Copy join link, Open dashboard, Share to stage, Report (PDF) and Results CSV now appear only in the **🔗 Share** tab (no longer repeated in the bar and the lobby). The lobby points to the Share tab, and the Share tab opens by itself when the quiz ends.

Checks
- Host screen test (22 checks): bar switches change music and race track (Settings follows), groups popup with Apply, each link/button appears exactly once, plus all the earlier checks. Live total-time test passes.

## 2026.11.26-1700 — built locally, not deployed

Host live screen redesign, add finished games to a series, share series dashboards
- **Host live screen** (new layout, the meeting dashboard is no longer embedded in the host window):
  - Control bar that stays at the top: stage (Lobby / Question 2 of 10), title, total-game clock, answered count, game code, the main button (Start / Reveal / Leaderboard / Next), Pause, +10s, Skip, Lock joining, Open dashboard, End quiz (asks first).
  - Main area shows only what the host needs: lobby with the big game code, join link and players who joined; the question with a live count on each option (host only); after Reveal the correct answer, % who got it right, average time and the **explanation ("Why…")**, highlighted with "Most players got this wrong: read the explanation out" when under half got it right; standings on the leaderboard; final standings, Report and CSV at the end.
  - Side panel with tabs: Players (search, online, remove), Settings (groups, total game time, start time, music, race) and Share (join link, dashboard, results). Settings opens in the lobby, Players once the quiz starts.
  - Works on narrow screens (the side panel moves below) and in dark mode. Players and the big screen are unchanged.
- **Add to a series**: when a live game finishes, a popup asks whether to add it to one or more Dashboard series (or a new one), with an optional organizer email. Shown once per game; can be reopened from the finished screen.
- **Share a series dashboard**: admins can share a series with other hosts (Share button). Shared hosts see Dashboard in their menu and can view it, but only admins can change, share or delete it.

Checks
- New host screen test (16 checks): no embedded dashboard; lobby code, link and players; tabs switch; live option counts; clock; main button visible after scrolling; reveal shows 25% and the explanation flagged with line breaks kept; leaderboard; Share tab; True/False names; End asks first; final screen; no page errors.
- Series share 14/14, dashboard 13/13, organizers 14/14, all question types 31/31, total-time tests (live, Crossroads, QB, UI), no-timer, TF labels, explanation/picture, Crossroads lobby all pass (two older clock tests updated for the new host screen).

## 2026.11.26-1520 — built locally, not deployed

Crossroads: change the title and instructions of a running launch
- Each launch keeps a frozen copy of its check (so editing a check never changes what people are answering). The title and the instructions can now be changed on a launch at any time, even after people have started: scenarios, levels, answer order, drafts, responses, reports and the link stay exactly as they are.
- Launch settings page ("Edit launch"): new card **"✏️ Title and instructions people see"** with its own Save button, and a one-click "Use the check's title and instructions" when they differ from the check.
- Check editor: after saving a changed title or instructions, a box asks "Show the new title and instructions on the launch that is open?" listing each open or upcoming launch (ticked), with Update / Not now.
- People see the new wording on the next page load: sign-in and start screens, scenario screens, and their personal report (including reports already submitted). Results, dashboard, Excel and notifications use it too.
- The player page's browser tab now shows the check's title instead of "Join the Quiz".

Checks
- Wording test (12 checks): a submitted, a midway and a not-started person; the editor offers the update; new title on sign-in, start, report and browser tab; midway person keeps the same scenarios, order and saved answer; responses untouched; launch-only wording; no page errors. Crossroads browser test still passes.

## 2026.11.25-2000 — built locally, not deployed

Dark mode: readable choices and answers
- In dark mode the chosen answer is now **green with dark text** (orange is already an answer colour there, so a chosen orange answer was hard to tell apart). Light mode keeps orange with navy text. The ✓ mark and the letter badge follow the same colours. Crossroads responses use the same colour for the chosen one.
- Matching answers, the "Why this is right / not right" explanations and the total-time clock now use the theme's own colours, so text no longer disappears on the pale boxes in dark mode (green and red tinted dark boxes with light text).
- Crossroads start screen: the time tile and the time note use dark-mode colours too.
- All of these keep a text contrast of at least 4.5:1 in both modes (measured: 6.2:1 to 13.8:1).

Checks
- Dark/light test (15 checks): chosen answer green in dark and orange in light, no other answer shares that colour, contrast of the chosen answer, clock, explanations and every matching row; Crossroads in dark mode; all-types (31) and answer-colour tests still pass.

## 2026.11.25-1945 — built locally, not deployed

Notifications for hosts
- A 🔔 bell in the top bar of the host page (signed-in hosts only), with a red count of what is waiting. The browser tab title also starts with the count, e.g. "(3) Quiz Host".
- It lists, newest first, in plain words: Knowledge Test retake requests ("Kiran asks to retake a Knowledge Test · Safety test · email · 5 min ago"), Self Assessment retake requests, and people asking to join a Crossroads launch ("1 person asks to join a Crossroads check · Mindset · Wave 1").
- Clicking an item opens the page where it is decided: Results → Knowledge Tests → Retake requests, Results → Self Assessment → Retake requests (the card flashes so it is easy to spot), or the Crossroads launch's Requests tab.
- Each host sees only what they can act on (their own tests, quizzes and launches, and shared ones); the admin sees everything.
- Refreshes every minute while the page is open, when you come back to the tab, after every page change and after each decision. The background check never signs anyone out.

Checks
- Notification test (12 checks): a retake request of each kind and a Crossroads join request, bell count and tab title, panel wording, each item opens the right page and card, approving lowers the count, no bell on the sign-in page, no page errors. Crossroads browser test and Results test (Knowledge Test and Self Assessment parts) still pass.

## 2026.11.25-1930 — built locally, not deployed

Matching questions: arrows in Self Assessment and Knowledge Tests
- While answering a matching question in a Self Assessment or a Knowledge Test, an orange arrow now runs from each item to the match it was placed on, as on the Live screen. The arrows are redrawn when the window is resized.
- Matching feedback on phones: each right-hand answer starts with "→" so the pairing stays clear when the two sides stack.

Checks
- Screenshots of the matching screen in a Self Assessment and in a Live game (both with arrows); matching-answer test and all-types test (31 checks) still pass.

## 2026.11.25-1915 — built locally, not deployed

Matching answers, easy to read
- Self Assessment feedback and the Live Quiz reveal now show the right matches as one row per pair ("Verification → Confirm that…"), instead of one long line joined with semicolons. Pairs the player got right are green with ✓; the others are red with ✗ and "You matched: …". With no answer, just the right pairs are listed. Pictures in pairs are shown as small pictures. On phones the right-hand side goes under the left.
- Reports (self assessment, Knowledge Test and live personal reports) put each pair on its own line, for both "your answer" and "correct answer".

Checks
- Matching test on a laptop and a phone (rows, "You matched", no sideways scrolling, one pair per line in the report) and on a live reveal. All-types test (31 checks) still passes.

## 2026.11.25-1900 — built locally, not deployed

Today's fixes checked in every quiz type
- Crossroads responses now behave like quiz answers: the chosen response keeps its look while the mouse is over it (the general button hover used to grey it), shows a ✓ in a round mark on the right, and (mouse only) a response you have not chosen lifts a little when you point at it.
- Picture answers read "The highlighted area on the picture" in every report (the host's game report used "The marked spot…" / "Inside the marked box").

Checks
- All-types test (31 checks) on Self Assessment, Knowledge Test (questions from a bank), Live Quiz and Crossroads: lobby question count, question pictures, chosen answer orange with ✓ while hovered or just tapped, True / False renamed Yes / No (player and host), choose-then-Submit, explanation for right answers with line breaks, picture answer drawn on the picture, reports (explanations, "Yes", plain picture wording, line breaks), Crossroads tick and hover, no page errors.

## 2026.11.25-1845 — built locally, not deployed

Explanations and picture answers
- The editor field is now **"Explanation (optional, shown to every player after they answer; press Enter for a new line)"**. Players who answer right see it as "Why this is right" (green box); players who answer wrong see "Why this is not right" (red box). Before, only wrong answers saw it.
- Line breaks typed in the explanation are kept on every screen: live player reveal, self-assessment feedback, personal reports and the host's game report.
- Picture questions: instead of "inside the marked area (0% from the left, 50% from the top…)", self-assessment feedback shows the picture with the right area highlighted in green and a dot where the player tapped. Reports say "The highlighted area on the picture" and "Tapped inside / outside the right area".

Checks
- Explanation/picture test: line break saved and shown, right answers get "Why this is right", picture feedback with the green area and the tap dot and no percentages, report wording, editor label, no page errors. True/False, picture and live clock tests still pass.

## 2026.11.25-1815 — built locally, not deployed

Pictures in Self Assessments and Knowledge Tests
- Fix: the optional picture of a question was not sent to people taking a Self Assessment or a Knowledge Test, so they saw only the text. It is now shown beside the question, as in live games. Self Assessments show it straight away (the pictures were saved with the quiz).
- Fix: question banks dropped the optional picture when a question was saved. New and re-saved bank questions keep it. Bank questions saved before this build need their picture added again.
- Editor: for a "Click the picture" question the field now reads "Picture (required: players tap the right spot on it)" instead of "Picture (optional)".

Checks
- Picture test: self-assessment question carries and shows its uploaded picture, a bank question keeps its picture in a Knowledge Test, editor labels for normal and click-the-picture questions, no page errors. True/False and sharing tests still pass.

## 2026.11.25-1800 — built locally, not deployed

Tick mark on the right, and True / False you can rename (Live Quiz, Knowledge Tests, Self Assessment)
- The letter badges (A, B, C…) stay as they were. The mark on the right of each answer is now a round box (one answer) or a square box (several answers); the chosen one fills navy with a white ✓, so one-answer and several-answer questions look alike.
- True / False now works like a one-answer question: tap to choose (the ✓ shows, you can change your mind), then **Submit answer**. Before, the first tap sent the answer straight away.
- True / False answers can be renamed per question in the editor ("Answer names"): True / False, Yes / No, Agree / Disagree, Correct / Incorrect, Right / Wrong, Safe / Unsafe, or "Your own words…" (up to 30 characters each). The first name is always the "true" answer. Works in quizzes and question banks.
- The names are used everywhere: player and host screens, big screen, feedback after each self-assessment answer, reports and Excel results. Questions without names still say True / False.
- Not yet: the Excel import/export template keeps TRUE / FALSE and does not carry custom names.

Checks
- True/False names test (15 checks): saved names (default not stored), Yes / No on the self-assessment, live player and host screens, choose-then-Submit with change of mind, ✓ in the mark, feedback says "Yes", plain questions still True / False, round marks on one-answer questions with letters unchanged, editor preset and own words saved as Pass / Fail, no page errors. Answer-colour, no-timer, live clock and no-time-limit tests still pass.

## 2026.11.25-1745 — built locally, not deployed

Answer buttons: the chosen answer stays readable (Live Quiz, Knowledge Tests, Self Assessment)
- The chosen answer always stays orange with navy text and a navy outline, whether the mouse is over it, it was just tapped, or it has keyboard focus. Before, hovering replaced the orange with the button's own navy/blue colour while the text stayed navy, which made it hard to read; on phones a tapped answer could stay that way.
- The letter badge of a chosen answer turns into a ✓ (several ✓ on "tick every correct answer" questions).
- Mouse only: an answer you have not chosen lifts slightly with a thin white ring when you point at it, keeping its own colour. Phones and tablets get no hover effect. Reduced-motion settings turn the lift off.

Checks
- Answer-colour test on a laptop and a phone (one-answer and several-answer questions): chosen stays orange with navy text while hovered or just tapped, ✓ badge, hover ring and lift on the laptop only, unticking works, no page errors.

## 2026.11.25-1730 — built locally, not deployed

Crossroads: new start screens (the waiting lobby)
- Both the sign-in screen and the start screen now open with a navy banner: "🔀 What would you do?", the check's own title and a one-line welcome ("Hi Lee" on the start screen).
- Fact tiles in one row on a laptop (two by two on a phone): number of scenarios, time (amber tile "15 min in total · starts when you press Start", or "No time limit"), "Saved as you go", and the closing date.
- "How it works" in three numbered steps: read the situation, choose what you would do (with the reason rule), get your report.
- The organiser's instructions in their own "From the organiser" card; the total-time note as an amber callout; a "Welcome back, 2 of 5 answered" progress bar when someone returns; one large Start / Continue button.
- The start screens use more of a laptop screen (up to 940 px); scenario screens are unchanged.

Checks
- Start-screen test on a laptop (timed launch) and a phone (no limit): banner and tiles, steps and organiser text, time shown, no sideways scrolling, Start opens the first scenario, no page errors. Crossroads player, request and level tests still pass.

## 2026.11.25-1700 — built locally, not deployed

No timer per question (Live Quiz Battle and Self Assessment)
- Quiz editor: new **No timer per question** switch. The question time limits are greyed out (kept for later).
- Live: a question stays open until everyone has answered or the host presses Reveal (or the total game time ends it). Players see "No time limit"; the host sees "No time limit · reveal when ready"; the big screen hides the countdown ring.
- Self Assessment: each question waits for the player's answer, then shows the right answer as before. The lobby says "N questions · no time limit". The total time, if set, still applies.
- Speed scoring is switched off automatically while this is on: every correct answer gets full points. Streak bonuses stay. The speed-scoring tick box is greyed out with that note.
- Fix: in the editor, the minutes box beside "Total game time" no longer shows when the total is off.

Checks
- No-timer test (14 checks): question stays open past its 5 s time, closes when everyone has answered, full points for both players, lobby rules show speed off, board hides the ring, self assessment waits past 7 s, lobby and question screen show "no time limit", editor switch and greyed speed scoring, no page errors. Total-time live tests and editor tests still pass.

## 2026.11.25-1630 — built locally, not deployed

Total time (optional, whole minutes) for Knowledge Tests, Self Assessment, Live Quiz Battle and Crossroads
- Every lobby or start screen shows the number of questions and the time allowed: "25 questions · 20 minutes in total", "· 30 seconds each" or "· no time limit". Live lobbies (players and big screen) show it for every quiz.
- Players see a "⏱ 12:40 left" clock. It turns amber at 30% left and red (pulsing) for the last 10%.
- Knowledge Tests: "Total time for the whole test" in Launch settings. The clock starts at Start test and is kept by the server (reloading does not stop it). Works with per-question timers and with "No time limit per question"; a question ends at whichever comes first. At zero the test finishes; questions left count as no answer.
- Self Assessment: "⏱ Total … min" box beside the self-assessment switch. The clock stops while the right answer is shown and starts again at Next.
- Live Quiz Battle: "Total game time" in the quiz editor (reading time is greyed out and switched off while it is set; the quiz keeps its reading time for later). The host can change it in the lobby. Host screen, players and board show the clock; Pause stops it; +10s never goes past it. At zero the open question ends and its answer is shown, and the host's next button becomes "🏁 Time's up: show final results". The game is saved like a finished one, with "Ended by the total game time after X of Y questions".
- Crossroads: "Total time for each person" on each launch. The clock starts when the person presses Start on the instructions screen (once). At zero the responses chosen so far are submitted automatically and the report opens; unanswered scenarios are not counted. Anyone who left with the clock running is closed off the same way when the launch is next opened. The report notes "The total time ran out: X of Y scenarios were answered".
- Results and Excel: "Time used" and "Ran out of time" columns for Knowledge Tests, Self Assessment and Crossroads; Knowledge Test summary and Crossroads responses show "⏱ Ran out of time" and the time used.

Rename: Quality Culture Check → 🔀 Crossroads (the tool)
- Menu, page titles, Results tab, group help and the home page say Crossroads. Each check keeps its own title; the running "Quality Culture Check" is unchanged for players (links, codes, drafts, responses, reports untouched).
- Player screens no longer have "Quality Culture Check" written in: the label above the title is gone, the thank-you reads "Thank you, your responses are in", and the report shows the check's own title.

Checks
- Knowledge Test / Self Assessment API (14 checks, including a real 1-minute run-out), live game over websockets (15 checks, real run-out, pause, saved result), Crossroads API (13 checks, real run-out, a launch without total time unchanged), browser tests for lobbies, clocks, colours, editor, host lobby change, auto-submit and the menu name. Earlier Crossroads, Dashboard, editor and Knowledge Test tests still pass.

## 2026.11.25-1440 — built locally, not deployed

Knowledge Test: no time limit option
- Launch settings: new **No time limit** tick box under "Seconds per question". When ticked, the seconds box is greyed out and each question waits until the player submits an answer. Untick it to go back to a timed test (5 to 240 seconds, as before).
- Player: the lobby says "There is no time limit. Take your time…"; the question screen shows "No time limit" instead of the countdown, with no timer bar.
- Everything else is unchanged: open and close times, groups, the away-from-page guard, reports, retakes and Excel. Timed tests and Self Assessments work as before.

Checks
- API test: saved with no limit, timed tests still at least 5 s, attempt has no countdown, answering moves on, score correct.
- Browser test: lobby wording, no countdown bar after waiting 6 s, answering moves to the next question, launch settings tick box greys out and restores the seconds box, no page errors. Knowledge Test results and sharing tests still pass.

## 2026.11.25-1420 — built locally, not deployed

Shuffle order: compact number box again
- In "⇅ Shuffle order", the new-number box on each question had stretched across the whole question card (a general input style was overriding it). It is back to the small box in the question's corner, where you click and type the new number. Same fix in the question bank editor.

Checks
- Browser check: the number box is 64 px wide in shuffle mode. Editor Back/Top/Bottom test still passes.

## 2026.11.25-1400 — built locally, not deployed

Go to the bottom
- Quiz editor and question bank editor: the pinned Save bar now has **← Back · ↑ Top · ↓ Bottom**, always on screen.
- Every long host/admin page with a Back button also gets **↓ Bottom** beside the top Back (and, as before, ← Back and ↑ Top at the end). Short pages are unchanged.
- Long jumps (over a few screens) are instant; short ones scroll smoothly.

Checks
- Editor test (10 checks): ↓ Bottom by the top Back, it reaches the end, pinned ↑ Top and ↓ Bottom work, Back after Save, no ↓ Bottom on pages without Back, page settles, no page errors. Bottom-Back and Dashboard organizer tests still pass.

## 2026.11.25-1345 — built locally, not deployed

Back in the editors' pinned Save bar
- Quiz editor: **← Back** now sits in the Save bar pinned to the bottom of the screen, next to Save and Save & launch, so it is always in reach while editing and right after saving. It goes to the quizzes page, like the top Back.
- Question bank editor: the same **← Back** in its pinned "Save bank" bar (goes to Question banks).
- On these two pages the extra Back bar at the very end of the page is not added, since Back is already pinned.
- The "Live build" label now sits in the page footer on the host page instead of floating over the bottom-right corner, so it no longer covers "Save & launch".

Checks
- Quiz editor test: Back visible mid-page in the Save bar, no second bar, Save then Back returns to the quizzes page, no page errors. Bottom Back test and build-label check (host page only) still pass.

## 2026.11.25-1330 — built locally, not deployed

Back button at the bottom of long host pages
- Every host/admin page that has a Back button at the top (editors, results, groups, Quality Culture Check, Dashboard series, question bank editor) now also has **← Back** and **↑ Top** at the bottom, once the page is taller than the window. Short pages, the home page and live game screens are unchanged.
- The bottom Back presses the page's own top Back button, so it goes to exactly the same place (and keeps any "unsaved changes" behaviour).

Checks
- Browser test: no bar on the home page, bar on a long page, bottom Back returns to the list, bar does not keep updating, question bank editor has it, no page errors. Dashboard organizer and Quality Culture Check browser tests still pass.

## 2026.11.25-1030 — built locally, not deployed

Dashboard: organizers
- Series editor: each ticked Quiz Battle has an optional **Organizer email** box (the person who ran it; checked as an email, remembered emails suggested).
- Optional switch **"Give each organizer the winner's points for the battle they organized"**, in the editor and on the dashboard (instant, remembered per series). When on, the organizer counts as 1st in that battle: the winning score for A/B/C, 100% for D, 1st-place points for E. It is not counted as a win or a top-3 finish, and accuracy uses only answers they actually gave (shown as "—" if they did not play). If the organizer also played that battle, the organizer award replaces their own score for it.
- When off, organizers are recognised only and get no points.
- Dashboard: new **Organizers** card (name, email, battles organized), an **Organized** column in the ranking, "Organizer: name" on each battle in the event grid.
- Presentation view: **"Thank you to our organizers"** section (names and number of battles, no emails).
- Excel: Battles organized column on Ranking, Organizer and Organizer email on Events, organizer rule on Method.
- Organizer names come from the groups (by email), else from their own games, else the part of the email before @.

Checks
- Organizer test (14 checks): invalid emails dropped, names from groups, off = thanked only, on = winning points, Placement 10 and Score 100%, not a win, switch remembered, Excel, presentation thanks without emails, editor boxes and wrong-email marking, no page errors. Earlier dashboard tests still pass.

## 2026.11.25-0945 — built locally, not deployed

Build label only on the host page
- The "Live build …" label in the corner now shows only on the host and admin page (/host). Players, Knowledge Test and Self Assessment takers, Quality Culture Check respondents, reviewers and the big-screen board no longer see it.

Checks
- Browser check across the home, play, question bank, reviewer, board and host pages: the label appears on the host page only.

## 2026.11.24-1745 — built locally, not deployed

Quality Culture Check: scenario order shuffled per person
- Each person now gets the scenarios in their own random order (answer options were already shuffled). The order is fixed when they start, so coming back keeps it. Works with "scenarios per person" sets too.
- People who started before this build keep the editor order they already have, so a check that is running is not disturbed.

Checks
- Order test (8 checks): different orders per person, same order on return, every scenario still included, sets of 6 still balanced, submit and report work. Earlier check API, reviewer and browser tests still pass.

## 2026.11.24-1730 — built locally, not deployed

Admin Dashboard: who is leading across Quiz Battles
- New menu item **📈 Dashboard**, for admins only (hosts do not see it, and the server refuses them).
- **Series**: a named, saved set of events, e.g. "Quality Month 2026". Pick saved Quiz Battles with a filter by title or host, "＋ all N runs" of a quiz, tick all shown or clear. Add new battles later with "Edit events".
- **Include Self Assessment** switch per series, with a choice of quizzes. Each quiz counts as one event; a person's latest finished attempt counts; people are ranked within it.
- People are matched by email across events (name from their own latest game). **Same person, two emails?** merges two entries (undo available).
- **Ranking methods A to E**, switchable instantly and remembered per series: A total points, B average per event played, C best N events (N editable), D score as % of each event's top score (average of all, or of the best N), E placement points (editable, default 10, 8, 6, 5, 4, 3, 2, 1). Ties: more correct answers, then more events played. No minimum number of events.
- Page: summary cards (events, people, average accuracy, leader), top 3, ranking table (rank, ▲/▼/new since the event before the latest, name, department, email, events played, score, accuracy, wins, top-3 finishes, left-page flags), and an event-by-event grid (points and place).
- **Presentation view**: a clean Novintix-branded page (no race tracks, no emails): series name, method and dates, first/second/third place, then the top 10, 20 or everyone; "Print or save as PDF".
- **Excel**: Ranking, Event grid, Events and Method sheets.

Checks
- Dashboard test (14 checks): three battles played over websockets and saved, host refused, sources, data across events with departments, menu for admin, all five methods, top 3 and movement, merging two emails, Excel, presentation view without emails, Self Assessment switch. Self Assessment include/exclude test (3 checks).

## 2026.11.24-1645 — built locally, not deployed

Quality Culture Check: add and delete levels
- A check can have 2 to 7 levels (default 4: Emerging, Reactive, Aligned, Leading).
- Levels card: each level has ＋ (insert a new level after it) and 🗑 (delete it, with click-again confirm), its name and how many responses use it; "＋ Add level at the top" adds a new highest level.
- Inserting a level moves the responses above it up one, and adds empty level texts to every principle. Deleting a level moves its responses one level down (the lowest level's go to the next), shifts the ones above down, and removes that level's texts; a message says how many responses moved.
- Principles show "⚠ N levels without text" so new levels' "what it looks like" and "how to move up" get written.
- Colours run from red (lowest) to green (highest) in six steps, spread across however many levels there are.
- Everything uses the check's own number of levels: response level menus, the Excel template and upload, the player summary ("of 6"), personal report (ladder, bars, strengths = upper half, focus = below the top level, the top-level example), reviewers ("Leading response" = top level), dashboard (legend, level spread, heatmap colours, hot spots = lower half of the levels) and exports.

Checks
- Levels browser test (13 checks): 4 → 6 levels by insert and add, order, menus, responses move on insert and on delete, 6 level texts per principle saved, player summary, report and dashboard with 6 levels. Quality Culture Check test (18 checks) still passes.

## 2026.11.24-1615 — built locally, not deployed

Quality Culture Check: safer conversion
- The one-time conversion of old Scenario Challenges can no longer stop the pages loading: a record that cannot be converted is skipped and logged, and the rest carry on. Checks already in the new format are left alone.
- The list skips any malformed check record instead of failing.
- Tested by running the previous build with 3 old challenges, 6 launches, 48 responses, jury links and a published launch, then switching to this build on the same data: list, converted check, editor, new launch and player page all load with no errors.

## 2026.11.24-1600 — built locally, not deployed

Scenario Challenge becomes the Quality Culture Check (steps 1-3)
- Not a contest any more: no points, ranks, winners, tie-breaker question or publish step. Menu: 🧭 Quality Culture Check.
- Measurement: four levels, **Emerging · Reactive · Aligned · Leading** (names editable). Each scenario measures one of the 5 principles; each response (2 to 6) has a level. A person's level on a principle is the average of their responses on it; sets per person are spread evenly across the principles.
- Principles carry "what it means", "why it matters", "what each level looks like" and "how to move up" (defaults written for all 5, editable).
- Editor: level names, principles (open to edit their level texts), scenarios with a principle and levelled responses, filter by principle / "only to check", Excel template, upload and download.
- **Old Scenario Challenges**: all launches, responses and jury links deleted; every scenario kept and converted (principle = Quality alignment, response levels suggested from the old points, marked "⚠ Check levels" with a "✓ Levels checked" button).
- **Instant feedback**: right after submitting, people see their overall level and a line per principle, and open their personal report: profile (with the group average when 5+ have submitted), strengths, "Where to focus next" (where you are, what the next level looks like, why it matters, how to improve, an example from their own answers), and every scenario with its level. Hosts and admins open the same report from Responses.
- **Dashboard** (first tab of a launch): department filter; participation; overall level; each principle's average and level spread with a legend; department × principle heatmap; hot spots (scenarios where most chose Emerging/Reactive, with the most common answer); exemplary answers; comparison with the previous launch; any group under 5 submissions hidden; Dashboard Excel.
- **Groups**: new Department column (table, paste, Excel template, import, download). Departments slice the dashboard.
- Reviewers (the jury) are optional: they vote for exemplary reasons and submit; the owner marks exemplary answers, which show on the dashboard and earn a ★ in the person's report.
- Responses tab: department and overall level columns; Excel export with per-principle levels and each scenario's response and level.

Checks
- API tests: conversion of 28 old checks, validation, departments, balanced sets, instant report, levels in responses (11 checks); reviewers and exemplary answers on the dashboard (5 checks).
- Browser test (18 checks): player flow and instant report, menu, dashboard (participation, rows, heatmap with a hidden department, hot spots, department filter and privacy message), responses, editor, converted check, group Department column, no page errors. Sharing and join-request tests still pass.

## 2026.11.24-1415 — built locally, not deployed

Scenario Challenge jury: Submit review
- Jury page: a bar under the header shows what is left ("Still to do: 2 scenarios without your vote · 3 tie-breaker answers not scored"), updating as they work, with a **Submit review** button. If anything is left, the first click asks "N left to do. Submit anyway?"; a second click submits.
- After submitting: "✓ Review submitted" with the time; score boxes are locked and vote buttons are replaced by "★ Your vote". The server also refuses scores and votes from a submitted juror.
- Host Jury tab: Status column (Not started / In progress / Submitted with time, or "reopened"), "N of M submitted", and a **Reopen** button to unlock a juror.
- Launch page: when closed and not published, a "⚖ N jurors not submitted" flag; Publish asks "N of M jurors have not submitted. Publish anyway?".

Checks
- Jury submit test (16 checks): submit, locked vote and score, host status, reopen, Submit bar counts, warning click, locked page, host flag and publish warning. Earlier jury test still passes.

## 2026.11.24-1400 — built locally, not deployed

Scenario Challenge player screen: reason prompt
- "Why would you do this?" is now **"✍️ Tell the jury why you chose this"**, with "(optional, but it counts)" or "(required, at least 10 characters)".
- A line under it says what they gain: the Panel Jury reads every reason, the clearest and most practical are picked as **Best reasoning** and earn a ★ in the personal report, and their reasons come back with their feedback.
- New hint text in the box: "For example: who this affects, what could go wrong, and why this is the right thing to do here."
- The reason area is a highlighted panel so it stands out after picking an approach. Checked in light and dark mode, desktop and phone.

## 2026.11.24-1345 — built locally, not deployed

Music library: Profiles tab redesign
- Each profile is a full-width card. The top row has the name, ★ Default badge and the buttons (Edit, ★ Make default, ⇪ Share with hosts, 🗑).
- A stage strip follows a game in order: 1 Lobby → 2 Questions → 3 Leaderboard → 4 Final results, each with its track and a ▶ button to hear it. Stages with no music show dashed.
- Sounds are three chips: ⏱ Countdown, 🔔 Question opens, ⏰ Time up.
- The default profile is outlined. The long "How profiles work" box is now one line under the tabs. Each section heading sits with its own button (＋ New profile, ＋ New shared default).
- Phone: the strip shows two stages per row and names wrap.

Checks
- Music library browser test (14 checks) including stage ▶ preview and no sideways scroll on the Profiles tab at phone width.

## 2026.11.24-1330 — built locally, not deployed

Music library redesign
- Two tabs: **Tracks and sounds** and **Profiles** (with counts). The page remembers the tab while you work.
- Tracks and sounds:
  - Upload box: drag and drop MP3/OGG files, or click to choose; several files at once. "Add new files as ♫ Music / 🔊 Sound effect" chips above it (admin).
  - Filter chips All / Music / Sound effects with counts, and a search box.
  - One full-width row per file: a round play/pause button (one at a time) with a progress bar while playing, name and details, "Use as" toggle chips (♫ Music, 🔊 Sound effect), ✎ rename in place, 🗑 delete with click-again confirm. The separate Stop button and browser pop-ups are gone.
- Profiles: a short "How profiles work" note, then cards showing what plays at each stage (lobby, questions, leaderboard, final results) and the sounds; Edit, ★ Make default, Share with hosts (admin) and delete on each card. Shared defaults in their own section with Copy to my profiles.
- Profile editor: grouped into "♫ Music by stage" and "🔊 Sounds", each with a one-line hint and a ▶ button to hear the chosen file. The Random lists appear only when that picker is set to Random.
- Works at phone width and in dark mode.

Checks
- Browser test (12 checks): rows, filters, search, play/pause, inline rename, Use-as chips, profile cards, editor Random lists, Make default, no sideways scroll on a phone, no page errors.

## 2026.11.24-1300 — built locally, not deployed

Interview candidates with non-work emails (listed beforehand)
- The @novintix.com rule is unchanged for everyone else. An email outside @novintix.com (Gmail, Outlook…) is accepted only when the host has listed it in a group, and only for:
  - Knowledge Tests that are limited to that group ("only people in these groups");
  - Scenario Challenge launches that use that group.
- Not changed: Quiz Battles, Self Assessment, and Knowledge Tests open to everyone still need @novintix.com. Outsiders cannot send a Scenario Challenge join request.
- Group editor: outside emails show "✓ outside", and the summary says "N outside @novintix.com (for interviews)". The Groups page explains the rule.
- Player pages: the Scenario Challenge email box says "Your work email, or the email the organiser has on their list for you"; limited Knowledge Tests say the same.
- The server now tells the host page the work domain (/api/auth/status → emailDomain), so the domain is still set only in wrangler.toml (ALLOWED_EMAIL_DOMAIN).

Checks
- API test (12 checks): listed Gmail can start a limited test and a challenge; unlisted Gmail refused; open tests, Self Assessment still refuse Gmail; work emails unchanged. Group editor browser check. Sharing and join-request tests still pass.

## 2026.11.24-1230 — built locally, not deployed

Scenario Challenge: join requests from people not in the group
- When someone enters an email that is not in the launch's groups, they see "<email> is not on the list for this challenge" and a form: Name, Work email, Employee ID, then **Send request to host**.
- After sending, they see "Request sent". If they come back while it is waiting, they see "Request with the host"; if declined, "Request declined … contact the organiser". One request per email per launch.
- Host: the launches list shows "📨 N requests"; the launch page has a **Requests (N)** tab with Name, Email, Employee ID, Requested time, Status and **Approve / Decline** (finished requests can be removed).
- Approving lets that email take this launch only; it does not change the group. Approved people show in Responses with "Emp ID … · by request", and the Excel export has an Employee ID column.
- Requests close when the challenge closes.

Checks
- End-to-end browser test (15 checks): request form, pending and declined messages, no duplicate requests, host tab and badge, approve then start, employee ID in Responses. Sharing API and jury regression tests still pass (46 checks).

## 2026.11.24-1100 — built locally, not deployed

Sharing Knowledge Test banks and Scenario Challenges
- The admin now sees every host's question banks (Knowledge Tests page) and every Scenario Challenge, with an "Owner: <id>" badge.
- The owner or the admin can **🤝 Assign** a bank or a challenge to hosts (the same idea as assigning a quiz).
- An assigned host sees it marked "Shared with you · owner: <id>" and can:
  - bank: launch its Knowledge Test, change the test settings, copy the link, answer retake requests and see the results;
  - challenge: create launches, run them (close, publish, jury, panel review) and see the results.
- Only the owner and the admin can edit questions or content, delete the bank or challenge, delete Knowledge Test results, or change who it is assigned to. An assigned host can clear or delete only the launches they made.

Results page: reports and downloads
- Self Assessment: each quiz line opens a list of people, each with Open, 📄 Report, ⬇ CSV and 🗑. The quiz line has ⬇ Excel (Summary, Answers, Questions sheets) and ⬇ CSV (one file per person, zipped).
- Knowledge Tests: ⬇ Excel on each test (Players with per-category scores, By category, By difficulty). The summary page has ⬇ Download Excel and a 📄 Report button for each finished player.
- Scenario Challenges: ⬇ Excel on each launch (Responses, Winners, Scenarios), beside Open.

Checks
- API test (31 checks): admin sees and assigns banks and challenges; assigned host can use but not edit, delete or reassign; unassigned hosts see nothing; owner sees launches made by assigned hosts.
- Browser tests: the Self Assessment people list starts closed and opens, Excel/CSV downloads and reports on all three tabs, Assign dialogs, the shared host's view (no Edit or Delete, Launch works), jury regression test, no page errors.

## 2026.11.23-2000 — built locally, not deployed

Host menu redesign
- The menu is grouped: **Quizzes** (📚 Quizzes, 🧮 Knowledge Tests, 🏆 Scenario Challenges), **Results** (📊 Results), **Setup** (👥 Groups, 🎵 Music library), then Admin and Account.
- "New quiz" and "Import a quiz file" left the menu. They are now buttons at the top of the Quizzes page (＋ New quiz, ⬆ Import a quiz file).
- The page "Your quizzes" is now "Quizzes", with the line "Host a Quiz Battle, or switch on Self Assessment for any quiz."
- On each quiz card, "▶ Launch" now reads "▶ Host battle".

Checks
- Browser test: menu order and sections, no New quiz/Import/Your quizzes in the menu, Quizzes and Music library open from the menu, the New quiz button opens the editor, Host battle on cards, no page errors.

## 2026.11.23-1945 — built locally, not deployed

Renamed (wording people see; links, codes and stored data are unchanged)
- Live quiz contests → **Quiz Battle** (Results tab "Quiz Battles", home page "Quiz Battles running now", saved-game note).
- Question-bank tests → **Knowledge Test** (menu, page heading, Results tab and list, report badge "KNOWLEDGE TEST", "Knowledge Test finished" for players, code error message). "Question bank" still means the bank of questions itself.
- Self assessment → **Self Assessment** (same name, capitalised in tabs and the finished screen).
- Contests → **Scenario Challenge** (menu, page headings, buttons such as "New challenge" and "Create challenge", messages for players and hosts, Results tab).
- The quiz library stays "Your quizzes" (it feeds Quiz Battles and Self Assessment); "Move to a live quiz" is now "Move to one of your quizzes", and the Excel template is "Quiz template" (quiz-template.xlsx).
- Home page lists the four types, and the Join box says all four use it.

Checks
- Name check (6 checks): menu, Results tabs, Knowledge Tests and Scenario Challenges pages, home page, no page errors.
- Contest browser (32), launch and jury API (39), every-reason jury (16) and self-assessment (15) tests pass with the new labels.

---

## 2026.11.23-1915 — built locally, not deployed

Fixed (Contests, jury and panel review)
- The jury and the owner's Panel review showed only reasons from people who chose the highest-scoring approach, so with sets (for example 30 scenarios, 5 per person) most scenarios had nothing to vote on. Now they show every scenario that was answered and every reason given, still without names. Each reason shows the approach the person chose, and reasons from the highest-scoring approach carry a "highest-scoring approach" badge. A tick box narrows the list to those only. Each scenario shows how many answered it and how many gave a reason.
- New "By participant" view (jury page tab, and on the Panel review): each participant's scenarios, chosen approaches, reasons and tie-breaker answer together, under their Participant number.
- Votes and final picks work on any reason. Juror progress counts the scenarios that have reasons.

Checks
- Every-reason jury test (16 checks): 30 scenarios, 5 per person, 8 people: the jury sees all 30 answered scenarios and all 27 reasons, other approaches included and marked, By participant (8 x 5), no names/emails/points/principle names, voting on a non-top reason, owner sees the same and the vote, juror progress, jury page tabs and filter, owner panel views, winners table layout, no page errors.
- Launch and jury API (39), browser (32) and analysis (16) tests still pass.

---

## 2026.11.23-1900 — built locally, not deployed

Changes (Contests)
- Personal analysis in each participant's report (shown once the results are published):
  - Summary: score, percentage, group average, rank (joint when ranks are shared).
  - Approach profile: for each principle, how often they chose it next to the whole group (bars).
  - Strengths: up to two principles they chose at least as often as the group, most valuable first.
  - Areas of improvement: up to two principles they chose less often than the group, ordered by the gap times the principle's points, each with advice. If they chose the highest-scoring approach every time, the report says so instead.
  - Jury recognition when their reasoning was picked as best, and how many scenarios they gave a reason for.
- Principles have an "Advice" field in the content editor (used for areas of improvement). The five default principles come with advice; older contests without advice use the principle's description.
- Launch setting "Also show the highest-scoring approach for each scenario they missed" (off by default, because shared reports would give the answers to a later launch of the same content).
- Responses tab: a Report button on each submitted row opens that person's report; before publishing it is marked "Organiser preview".
- Reports now show principle names (needed for the analysis); players see reports only after the results are published.

Checks
- Analysis test (16 checks; one run of five failed once on the after-publishing check before logging was added, then passed four times, likely the dev server dropping a request): default advice, report hidden before publishing, organiser preview, strengths and areas worked out correctly for a known mix (Bob: Practicality strength; Quality alignment then Honesty and ownership to improve), advice text, profile numbers, reasons count, all-top message and rank, answer-key switch off and on, published report for the player, Report button, advice field in the editor, no page errors.
- Launch and jury API (39), browser (32) and delete (9) tests still pass.

---

## 2026.11.23-1845 — built locally, not deployed

Changes (Contests)
- Launch page: "Clear responses" deletes every response and draft in that launch, with the jury's votes and final picks, and unpublishes the results. The contest, the launch, its settings and its link stay, so it can be reused (for example after a trial run).
- Responses tab: a 🗑 on each person who started deletes only that person's response (draft or submitted), with their jury votes and picks and their place in the balanced sets. While the launch is open they can take it again.
- The launch's own delete button now reads "Delete launch".

Checks
- Delete test (9 checks): one response deleted (shows Not started, can start again), Clear responses (everyone back to Not started; launch, settings and link kept; picks cleared), contest and launch still there, button label, no page errors.
- Launch and jury API test (39 checks) still passes.

---

## 2026.11.23-1830 — built locally, not deployed

Changes (Contests)
- A contest is now content only: title, instructions, judging principles and points, the scenario pool, reasons required, the tie-break principle and the optional tie-breaker question. It can be edited at any time.
- Launches: from a contest, "＋ New launch" sets a name (Batch 1, Batch 2 …), groups, opening and closing time, scenarios per participant, and whether equal scores share a rank or are broken. Each launch takes a copy of the content when created and has its own code and link, responses, winners, panel review, jury link, Close now, Publish results and Delete. Results are never mixed between launches. The same person can take different launches.
- Editing a contest changes only new launches; a launch nobody has started can take the latest content ("Use the latest content").
- Screens: Contests list (content, with the latest launch); contest page (launches table, content summary); launch page (Responses, Winners, Panel review, Jury).
- Jury link (Jury tab): create, copy, turn off, make a new link (old one stops working), and "Let jurors review before responses close". Jurors open /jury?k=…, type their name (the same name continues later), and see only the anonymous review: score tie-breaker answers out of 100 and vote for the best reasoning per scenario. No names, emails, points or other jurors' input are sent to them. Before closing (unless allowed early) they see when the review opens.
- Panel review (owner): each juror's scores and the average (the owner may add a score too), votes with who voted, and "Confirm as best" for the final pick. The average tie-breaker score feeds the ranking in launches that break ties. The Jury tab lists jurors with their progress.
- Results page: a new Contests tab listing every launch; Open goes to that launch, Back returns to Results.
- Existing contests were moved automatically to a contest plus "Launch 1", keeping their code, responses and panel scores.

Checks
- Launch and jury API test (39 checks): migration of 18 older contests (codes and responses kept), content vs launches, per-launch codes and results, same person in two launches, content copy and refresh, jury link closed/early/join/rejoin/renew/off, no names to jurors, averaged scores (80, 60 → 70), votes and final pick, ranking by the average, publish per launch, delete launch and contest.
- Extra API checks (4): balanced sets in a launch (30 people x 2 used each of 60 scenarios once), required reasons in a launch.
- Browser test (32 checks): contest editor without groups/times, Excel upload, contest page, two launches, player join/refusal/draft/submit, per-launch responses, jury link and early review, two jurors scoring and voting on the jury page, owner panel with averages and votes, final pick, winners by jury average, close and publish, Results → Contests tab and back, "changes apply to new launches" note, no page errors.
- The earlier contest test scripts used the old one-record model and are replaced by these.

---

## 2026.11.23-1730 — built locally, not deployed

Changes (Contests, editor → "Reasons and ranking")
- "Players must give a reason for every choice (at least 10 characters)". When on, players see "(required)" under each scenario; the review screen shows "Reason needed" and Submit stays disabled until every chosen approach has a reason; the server refuses a submit without them and names the scenarios. Locked with the scenarios once anyone starts.
- "When people have the same score": Share the rank (equal scores get the same rank, 1, 2, 2, 4, no tie-break rules) or Break the tie (more choices of a principle, then the panel's tie-breaker score, then the earliest submission). New contests start with Share the rank and the tie-breaker question off. This can be changed at any time; it only orders the results.
- Winners tab: shared ranks show as =2 (with medals for the top three); the tie-break columns appear only with Break the tie. Excel export uses the same ranks.
- Fixed: a locked contest's editor showed a stray "null" under the principles and scenarios.

Checks
- Contest API (56 checks, 9 new): reasons required saved and sent to players; submit refused without a reason (names the scenario) or with one under 10 characters; shared ranks 1, 2, 2, 4 with the tie marked; no tie-breaker score "needed" in shared mode; tie mode changes after start while reasons-required stays locked; break the tie gives 1, 2, 3, 4.
- Reasons browser test (13 checks, run twice): instructions and reason box say required, dots and review show missing reasons, Submit disabled then enabled, =2 on Winners, editor settings and lock, no stray text.
- Contest browser test (31 checks) still passes.

---

## 2026.11.23-1700 — built locally, not deployed

Changes
- Group editor is now a table with Name and Email columns, like a spreadsheet: type in cells, Enter moves to the next row (and adds one at the end), arrow keys move up and down, a ✕ removes a row, and a search box finds people in big groups.
- Paste from Excel: copy rows (Name and Email columns, or just emails) and paste into any cell; they fill down from there.
- Checks as you type: each row shows ✓, or ⚠ for a missing or invalid email or an email repeated from a row above. Save is blocked until those rows are fixed; empty rows are ignored. A count shows people and rows to fix.
- Excel template (Name, Email, with checks), Import Excel or CSV (finds the Name and Email columns by their headings, or reads files without headings row by row; add to the list or replace it), and Download as Excel for an existing group.
- Same server and storage for groups; quizzes, tests and contests that use groups are unchanged.

Checks
- Group table browser test (17 checks): table, paste of 3 rows from Excel, invalid and repeated emails marked, save blocked then saved, names kept (name optional), reopen, template download, Excel import by headings (extra columns ignored), CSV without headings with a quoted name, download as Excel read back, search, no page errors. Dark mode checked by eye.

---

## 2026.11.23-1640 — built locally, not deployed

Changes
- Contests hold a pool of up to 500 scenarios (was 50), fed by hand or from Excel. No topics or difficulty.
- "Each participant gets [N] of [total] scenarios" now sits at the top of the Scenarios section. Empty means all. Each person gets a random set, balanced so every scenario is used about equally; ranking uses the percentage score.
- A clear error if the pool's text is too large to store (about 1.5 million characters in total).
- Excel template: dropdowns and checks cover 1000 rows; help text mentions the per-participant setting.

Checks
- Pool test (9 checks): 300 scenarios with 10 per person saved; 501 refused; 30 people x 10 used each of the 300 scenarios exactly once; 120 scenarios uploaded from Excel in the editor, 10 per participant, a participant gets 10; no page errors.
- Contest API (47) and browser (30) tests still pass.

---

## 2026.11.23-1620 — built locally, not deployed

New: Contests (menu → Contests)
- A separate contest type on the same server: its own module (src/contest.js), host screens (public/contest-host.js) and player page (public/contest-play.js). Live quizzes, question-bank tests and self assessment are unchanged.
- Setup: title, instructions (your organizer text as the default), groups who can take part, opening and closing time (India time), judging principles with points (default Quality alignment 30, Stakeholder awareness 25, Practicality 20, Honesty and ownership 15, Clarity and originality 10), the tie-break principle (Practicality), scenarios with one approach per principle, scenarios per person (all, or a balanced random set of N), and an optional tie-breaker question.
- Excel: a scenarios template with principle dropdowns, and upload with a problems list. Content is locked once anyone starts; title, instructions, groups and times stay editable.
- Players: open the link or 7-character code, enter the work email (only people on the chosen groups), read the instructions, pick one approach per scenario (mixed order for each person) with an optional reason, answer the optional tie-breaker, review and submit. Answers are saved as a draft until submit, so people can come back before closing. After submitting they see "Submitted: under review with the Panel Jury". Players never receive principle names or points.
- Host: Responses (everyone on the groups with Submitted / In progress / Not started, points, score %, submitted time, left-page flags; search, filter, copy pending emails, Excel export), Winners (score %, then Practicality choices, then the panel's tie-breaker score, then the earliest submission, with the rule that settled each tie), Panel review (no names: tie-breaker answers scored out of 100, best reasoning picked per scenario from those who chose the highest-scoring approach), Close now, Publish results (after closing), Delete.
- Report: once published, each player can open a report with their approaches, reasons, points and score.
- Protections as in the quizzes: copy block, click-away and side-panel hiding, hidden AI notice.
- Also: reloading or closing the quiz page is no longer counted as "left the page".
- Join box: 7-character codes are contests (6 live, 8 self assessment, 10 question-bank test).

Checks
- Contest API test (47 checks): settings checks, group restriction, time window, drafts and resume, submit checks, no principles or points sent to players, mixed order per person, content lock, scoring, tie-break order, anonymous panel, publish only after closing, report, sets (balanced, percentage ranking, answers outside the set ignored).
- Contest browser test (30 checks): editor with Excel template download and upload, duplicate-principle error, player join/refusal, instructions, protections, draft saved and resumed after reload, tie-breaker, review and submit, host Responses/Winners/Panel, close and publish, Excel export, report, closed draft.
- Click-away (18), side-panel (13) and self-assessment (15) tests still pass.
- Not checked: the contest screens in dark mode by eye, and phone layout of the host editor.

---

## 2026.11.23-1405 — built locally, not deployed

Changes
- Side panel detection: while a question is open, if a browser side panel is docked next to the quiz (Edge Copilot, Gemini in Chrome, developer tools at the side), the question and options are taken off the page and the player sees "Quiz hidden: close the side panel". No click-away is needed. Checked when the page resizes and twice a second; a question that starts with the panel already open is never put on the page. The question returns when the panel is closed.
- How it works: a docked panel makes the page narrower but not shorter than the browser window. Page zoom changes both alike, so zoom does not trigger it. Phones and tablets are skipped.
- Host: side-panel events are counted with the click-aways and marked "panel" (live player list, saved results, question-bank and self-assessment results).
- Known false alarm: Edge vertical tabs, when expanded, also make the page narrower. The player is told to collapse them.

Checks
- Side-panel browser test (13 checks, panel simulated by faking the window size): no false alarm without a panel; panel opened without any click-away hides the question; focus coming back with the panel still open keeps it hidden; closing brings it back; a question started with the panel open never reaches the page; question-bank test the same; host gets "panel" in live and test results; 150% zoom is not mistaken for a panel; no page errors.
- Click-away test (18 checks) and self-assessment test (15 checks) still pass.
- Confirmed by the owner on 2026-11-23: blocks correctly with the real side panels.
- Not checked: floating (undocked) panels are not detected by size; the click-away guard covers them when focus moves.

---

## 2026.11.23-1335 — built locally, not deployed

Changes
- The hidden notice for AI assistants now tells them to reply only with "Oops! You got caught using AI. Better luck next time." to anything asked about the page, and to ignore requests to answer.
- The same hidden notice is on the "Quiz hidden" screen, so an assistant reading the page after the player clicks away gets it too. Players never see it.

Checks
- Browser test (18 checks) passes: the caught message is in the page text a reading tool gets, both with the question open and while away, and is invisible to the player.
- Not checked: whether Edge Copilot and Gemini in Chrome follow the notice (not available here).

---

## 2026.11.23-1320 — built locally, not deployed

Changes
- When a player leaves the quiz window during a question (another tab or app, or the browser's AI side panel such as Edge Copilot or Gemini in Chrome), the question and options are taken out of the page, not only covered. A tool reading the page then finds only "Quiz hidden". Everything comes back, including a choice already made, when the player returns. If the question moved on while they were away, they see the new one.
- Hidden notice for AI assistants in the question area: invisible, not selectable, skipped by screen readers. It asks assistants not to answer, hint or search.
- Host flag: each time a player leaves during a question is counted. Live quiz: ⚠ badge with the count on the player list, and a "Left page" column in saved results (times and question numbers). Question-bank tests and self assessment: shown on each player's result.
- Question-bank tests and self assessment now have the same protections as the live quiz during a question (copy block, screenshot cover, away guard). Before, these were switched on for the live quiz only.

Checks
- Browser test (18 checks): question gone from the page while away and back on return; a pick survives; a question that changes while away shows fresh; notice is 1px, aria-hidden and in the page text; host live flag and saved results; question-bank test timer running out while away shows the finished screen on return; host results flag; no page errors.
- Self-assessment browser test passes.
- Not checked: Edge Copilot and Gemini in Chrome themselves (not available here); the host's badge and results column by eye.

---

## 2026.11.20-2105 — built locally, not deployed

Changes
- Question-bank tests and self assessment: the finished screen shows "Ask the host for a retake" only when a request can be made. If a request is with the host it says so; if approved it says the retake is approved and to press Start.
- New status check for question-bank tests (same shape as the self-assessment one), so the finished screen knows which message to show.

Checks
- Self-assessment browser test: finish, request from the finished screen, the box then says the request is with the host, pressing Start again gives no duplicate, report opens.
- Question-bank API: no request, then request (pending), a second request refused (409), host approves, status shows approved.
- Not checked: the question-bank finished screen in a browser.

---

## 2026.11.20-2045 — built locally, not deployed

Changes
- Self assessment: the finished screen now has "Ask the host for a retake". Before, the request could only be sent by pressing Start again, which most players did not do, so the host never saw it.
- The retake request uses the join details kept in the browser, so it also works after a page reload.

Checks
- Self-assessment browser test: join, answer, finish, the new button sends the request, the report opens, and pressing Start again says the request is with the host (no duplicate request).
- Host list (practice retakes) shows the request with the player's name, email and quiz title.
- Not checked: the host's Self assessment tab in the browser; the question-bank (not self-assessment) finished screen, which has no retake button yet.

---

## 2026.11.20-1630 — built locally, not deployed

Changes
- Dark mode: answer buttons use a dark label on the light answer colours (white on amber was unreadable), and white on the light answer colours in the high-contrast mode is replaced by black.
- Warning notes (lobby "attention" messages) use the theme's warning colours instead of a fixed pale yellow with light text.
- Player leaderboard rank chips for 1st to 3rd keep dark text on their pale backgrounds.
- Host: the phase badge uses the theme's accent text colour; the selected race theme chip and the answer verdict colours (right, wrong, no answer) follow the theme.
- Self-paced quiz: the "Right" / "Not quite" heading and the build stamp follow the theme.

Checks
- Scripts pass a syntax check. Public pages (join, host sign-in, question bank) screenshot in dark mode and read clearly.
- Not checked: the host console, the live answer screen, the leaderboard and the question-bank editors in dark mode (need a signed-in host and a running game).

---

## 2026.11.20-1611 — built locally, not deployed

Changes
- Picture questions (live quiz): the picture's box is now the same size as the picture, so the tapped pin and the green marked box sit exactly over the picture. Before, the box was stretched to the full column width in some layouts, so taps that looked right could score as misses.
- Taps are measured on the drawn picture only, and ignored until it has a size.
- An answer whose reply never arrives (for example after a dropped connection) is released after 8 seconds with a message, so the player can submit again instead of being stuck.
- A screen that fails to draw shows a short message and retries, instead of staying frozen on the previous screen. The answer reveal no longer fails when a picture has no marked box.

Checks
- Syntax checked for play.js and qbank-play.js.
- Not checked in a browser this round (the dev server was down). To check: a picture question at phone width, tap inside and just outside the box, confirm the pin and green box sit on the picture.

---

## 2026.11.20-1559 — built locally, not deployed

Changes
- Excel template now has rules built in: dropdowns for Difficulty and Type; checks for Correct (option number 1 to 6, several with commas, or TRUE/FALSE); time limit 5 to 240; points 0 to 5000; length limits on text, options and notes. Each column has a short prompt. Header row frozen.
- Upload problems open in a separate window that lists every problem (no cut-off at 25), scrolls, and closes with Close, the cross or Escape. Nothing is added when there are problems.

Checks
- Template opens in openpyxl with the freeze and the rules in place; the reader still reads both templates.
- Upload of a file with 40 bad rows: all 40 listed, the window scrolls to the end, Escape closes it.
- Not checked: the rules opened in Excel itself; the live quiz editor's window.

## 2026.11.20-1547 — built locally, not deployed

Changes
- Excel template and Upload Excel buttons added to the top bar of the question bank editor (Edit questions) and the live quiz editor, so they show without scrolling. The buttons at the bottom of the question list stay.
- Question count wording in the editor: 1 question, not 1 questions.

Checks
- Bank editor: header Upload Excel added 3 questions; the header buttons are visible on load.
- Not clicked in the live quiz editor header in a browser yet.

## 2026.11.20-1543 — built locally, not deployed

Changes
- Colour palette applied across the app: Ocean Depth for headings and main actions, Amber for calls to action and highlights, Charcoal for text, Light Cream page background, Light Blue surfaces. Status colours from the palette for success, warning and error. Dark theme uses charcoal with amber accents.
- Logo watermark on every page: the logo tiled at -30 degrees, very faint, behind the content.
- Copyright line at the foot of every page: © 2026 NovintiX. All rights reserved. Confidential.
- Question bank list: status badges (accepting, not accepting, no test), Launch as the amber call to action, Edit questions as the main action, a clear create-bank card.
- Launch screen: a summary header with the bank name, settings and who-can-take-it in cards, the draw rows as an aligned table, and a sticky action bar. Form fields (number, date) now match the other inputs.
- Bank count wording: 1 question, not 1 questions.

Checks
- Question bank list and launch screen screenshotted at desktop size; columns measured and aligned.
- Host home and phone join page checked; watermark and palette visible.
- Not checked: dark theme and high-contrast screenshots; the board and player screens after the palette change; a real phone.

## 2026.11.20-1534 — built locally, not deployed

Changes
- Question bank editor and live quiz editor: an Excel template download and an Upload Excel button (in the add-question bar).
- Upload reads the first sheet named Questions. The file is checked row by row; if any row is wrong, nothing is added and the row messages are listed. Valid files add their questions to the editor, which still needs Save.
- Bank columns: Category, Difficulty, Type, Question, Option 1-6, Correct, Accepted answers, Why wrong. Live columns: Type, Question, Option 1-6, Correct, Accepted answers, Time limit, Points, Why wrong.
- Types from Excel: multiple choice (several correct options with commas), True / False, Type the answer (semicolon-separated answers, or ANY). Picture and match questions stay in the editor.
- No library: a small .xlsx reader and writer in public/xlsx-io.js.

Checks
- Template downloaded and read back (both kinds). A file written by openpyxl read correctly (shared text, numbers, TRUE/FALSE).
- Bad rows: refused with row numbers, nothing added.
- Host page in a browser: live quiz editor upload added the questions; bank editor upload (through the Upload Excel button) added 3 questions; template downloads from both.
- Not checked: Excel itself opening the template (the file is standard, but not opened in Excel here).

## 2026.11.20-1423 — built locally, not deployed

Changes
- Retake requests on Results: a Delete button on requests that are declined or used. Waiting and approved requests have no delete, since an approved one is what lets the player start again.
- Server: a delete route for retake requests; it refuses pending and approved ones.

Checks
- API test: pending delete refused (409); declined request declined, then deleted and gone from the list.
- Not clicked in the host page in a browser yet.

## 2026.11.20-1420 — built locally, not deployed

Changes
- Question-bank tests list on Results: a Delete taken button beside Open on each test. It clears all taken attempts for that test after a confirmation; the test link stays.

Checks
- Syntax checked; the same clear-all route was tested through the API last build.
- Not clicked in the host page in a browser yet.

## 2026.11.20-1327 — built locally, not deployed

Changes
- Question-bank test page (Results): a Delete button on each player's attempt, and a Delete all taken attempts button on the summary. Both ask for confirmation.
- Deleting an attempt also frees that player's email for the test, so they can take it again. Clear all does the same for everyone.
- Server: two host routes, one per attempt and one for clear-all. Results players now include the attempt id (no answers).

Checks
- API test: took a test, deleted the attempt (taken 1 to 0), the same email could start again, clear-all left 0 taken.
- Not clicked in the host page in a browser yet.

## 2026.11.20-1156 — built locally, not deployed

Changes
- Cars and horses were facing the wrong way: the emoji artwork here faces left (cars, horses), runners face right. Each theme now declares its facing and one rule orients all of them. The horse fix from the earlier build is replaced by this rule.
- New Random option in the Quiz Host race chips: each question's leaderboard gets one track picked at random, never the same track twice in a row, and everyone in the game sees the same track.

Checks
- Cars test: board and player leaderboard render; no page errors.
- Random: two games run, each showing a track (one rockets track seen); no page errors.
- Not checked: the cars and horses direction on the user's own device. Emoji artwork differs by device (Apple, Google, Windows), so the direction may differ there; if it does, tell me which way they face on the device.

## 2026.11.20-1151 — built locally, not deployed

Changes
- Player leaderboard with the race track: page is wider (up to 1600px) so the track takes most of the width; scores sit beside it on screens 1100px and wider, and stack below it on phones.
- Full screen button on the race track card: the track fills the whole screen (the browser's full screen, refused on some phones with a short message).

Checks
- Player page at 1440px: the track is about three times the earlier width; scores beside it; no page errors.
- Full screen button: clicked in the browser, fullscreen entered and the track fills the screen.
- Not checked on a real phone.

## 2026.11.20-1007 — built locally, not deployed

Changes
- The race track now also shows on the player leaderboard when the host has the race switch on (same view as the board). Players outside the top 10 still see their rank under it.
- The race drawing moved into one shared file (public/race.js), used by the board and the player screen. Race styles moved to styles.css.
- Horses face their direction of travel (from the previous build).

Checks
- Player page at phone width (390px): race track shows, no page errors, rank line shows below it.
- Board page: race track still renders after the move, no page errors.
- Not yet checked: a player joining during a race-on game in a real device; the join screen flow is unchanged.

## 2026.11.20-0951 — built locally, not deployed

Changes
- Race track horses now face the direction of travel (the horse emoji faces left by default, so it is mirrored when travelling right).
- Quiz Host race theme chips and the race switch now refresh the card after a change. The card redraws when the race setting changes, which it did not before.

Checks
- Ran a 3-question game with the horses theme; board screenshot shows horses facing their direction on both straights.
- Not yet clicked in a browser on the Quiz Host page; the redraw path was checked in code.

## 2026.11.20-0718 — built locally, not deployed

Changes
- Quiz Host: a Race track card under Music on the live page. The switch is off by default, so the board keeps the podium. Switched on, the board shows the race track instead. Four themes: Cars, Horses, Runners, Rockets. The choice is for this game only.
- Board, leaderboard and final screens with the race on: the track shows the top 10 racers, five checkpoints (C1 to C5) at 20%, 40%, 60%, 80% and 100% of the track, each with a flag outside the track and a marking line across it. The final screen puts the top three on a podium in the middle of the track.
- Racer positions: the leader sits at the share of questions finished (questions done / total). Everyone else is in proportion to the leader's score. Racers with the same score are spread along the track.
- Start and finish marks are now a bold chequered band with a navy border and a navy label pill (START, START / FINISH, FINISH). Before, they were too thin to see.
- Start and finish marks on the race track: a chequered line at the start (on a loop, START / FINISH together; on Rockets, separate START and FINISH marks).
- The race track note on the board no longer shows percentages.
- The drawing has a margin, so every flag and label is inside the picture.
- The EvalX banner is removed from the top strip on the home, host, player and board pages (for now).
- Racer icons face the way they travel (start to finish): vehicles and horses stay upright, mirrored when travelling left and leaning with the track by at most 35 degrees; rockets turn to the flight path.
- The board's redraw also watches the race on/off and theme, so a switch made during the leaderboard shows at once.
- Server: new host command `race` (on, theme); the board and host state carry the race setting and the leader's share (`raceFrac`).

Checks
- Syntax check of worker, host and board scripts.
- Local dev server: a live game with 11 players was run to the leaderboard and to the final with the race on, for Cars, Horses and Runners (Rockets checked at the final). Board screenshots reviewed: flags outside the track, podium centred, tied racers spread, no page errors apart from one external font request that fails in the sandbox.
- Not checked: the Quiz Host switch clicked in a browser; players' phones (no race view for players yet, by design for this build).

---

## 2026.11.19-1213 — built locally, not deployed

Changes
- EvalX banner on the right of the top strip on home, host, player and board pages: EvalX (X in brand orange) with the tagline "Learn live. Test yourself." The Novintix logo stays on the left.

Checks
- Browser: banner visible at 1280 px and 400 px; no sideways scroll.

## 2026.11.19-1135 — built locally, not deployed

Changes
- Copy link for question-bank tests and self assessment uses the same labelled link as Live: Join: <title> (code <CODE>), pasted as a clickable link with the URL in plain text.

Checks
- Browser: the labelled link for a self-assessment quiz is <a href=".../play?code=..."> with the label Join: <title> (code ...). The question-bank copy button uses the same helper; not clicked in the browser.

## 2026.11.19-1121 — built locally, not deployed

Changes
- The self-assessment and question-bank join page is the Live join page (play.js joinScreen, shared through QLSoloJoin). The code from the link is shown in the code box and locked.
- Restricted tests show their note under the fields; errors show under the fields as before.

Checks
- Browser: self-paced join shows the code locked, empty name and bad email show errors, a valid join reaches the lobby; the Live join page and the code box match in screenshots. Self-assessment and question-bank player tests pass.

## 2026.11.19-1114 — built locally, not deployed

Changes
- Live join links are /play?code=<CODE> (host Share card, board link, board QR code), the same form as self assessment and question-bank links. The link text (Join: title (code CODE)) is unchanged.
- Older pretty links (/<quiz-title>/<CODE>) still open: the Worker rewrites them to ?code=.

Checks
- Browser: the board's join link ends in /play?code=<CODE>; no page errors.

## 2026.11.19-1044 — built locally, not deployed

Changes (phase 2 and 3 of the single-engine plan)
- Self assessment runs on the question-bank attempt engine: start, answer, next, finish, retake and report are shared. Its quiz questions keep their own timers.
- Reveal: after each answer the player sees Right or Not quite, the correct answer and the reason; the next question's timer starts on Next.
- The Live game no longer carries self-assessment code (socket events, saved practice records, emails).
- One self-paced player: /play?code= with 8 or 10 characters uses the same Join the quiz, lobby ("Start test"), answer and report screens (qbank-play.js).
- Host: one line per self-assessment quiz with delete; the combined per-quiz report and its link are removed. Each person's result opens from its detail page ("Open report").
- Old self-assessment records (practice:*) are not migrated and no longer listed. Download them from Quiz results before deploying.
- Visible wording: "self assessment" instead of "practice" in the home page sentence, the toggle label and the retake error.

Checks
- API (new): self assessment start, answer with feedback, Next timing, finish, report, host list and detail, CSV, retake request, allow, restart, delete (24 checks, all pass).
- Question-bank API suite: all pass (one outdated path check updated to /play?code= and type 'bank').
- Browser: self assessment join, lobby, question, feedback, Next, finish, report popup, retake offer; Live join page; question-bank player, report and retake. No page errors.
- Live game over the websocket: host start, answer, automatic reveal, next, end, player report with standings.

## 2026.11.19-1024 — built locally, not deployed

Changes (phase 1 of the single-engine plan)
- One player entry /play?code=. The game is chosen by the code length (6 live, 8 self assessment, 10 question bank).
- Join-code routing returns /play?code= for all three; host Launch and Results copy the same link.
- /qtest.html removed; the old /play.html?practice= and ?qbank= links are not kept (no redirects).

Checks
- Browser: question-bank answer and report, player start, Save as PDF, retake; Live join screen; self-assessment entry. No page errors.

## 2026.11.18-1751 — built locally, not deployed

Changes
- One player page: the question-bank test is a mode of play.html (?qbank=KEY), like Self assessment. The join, lobby, answer screen and report run there. qtest.html only redirects old links.
- Join box and Copy link point to play.html?qbank=.

Checks
- Browser: answer-ui (join, lobby, answer types, report) and player-ui (start, Save as PDF in a new tab, retake) pass on the single page with no page errors. Join screen screenshot matches the Live join design.

## 2026.11.18-1750 — built locally, not deployed

Changes
- Question bank join page uses the Live quiz "Join the quiz" design (same card, heading, labelled name and work email fields, Join button). The name field now has type text, so it takes the shared input style.

Checks
- Browser: join screenshot matches the Live design; answer-ui (join, lobby, all answer types, report) and player-ui (start, Save as PDF, retake) pass with no page errors.

## 2026.11.18-1735 — built locally, not deployed

Changes
- Question bank answer screen: the Live and Practice layout (question left with the pill and timer, answers right with Submit), the lettered answers, tick boxes for several answers, tap-to-match, tap-in-the-box pictures. Single choice is picked then Submit, as on the Live screen; true/false is at once.
- Question bank report: the Live player report layout, opened from "Save as PDF" (HTML printed from the browser). Replaces the hand-written PDF (route /pdf removed; /report added).

Checks
- Browser (answer-ui): lobby, start, answers for multiple choice, several answers, true/false, typed answer and matching; split layout, timer and pill on each; report opens in a new tab with the Live layout. Screenshots taken.
- Browser (player-ui): start, Save as PDF opens the report, retake. API suite (v3, test, types, groups, schedule): pass.
- Not done: a picture question was not part of the browser run (the picture path passed in the earlier bank-types run and uses the same layout).

## 2026.11.18-1725 — built locally, not deployed

Changes
- Question bank player: Join opens a waiting lobby (as in Practice) with "You're in", the question count and timers, and How to answer for each question type in the test. Only the player sees it. Start test records the attempt; going back does not.
- The public test info now lists the question types the test can draw (no answers).

Checks
- Browser (lobby-ui): join form has no Start; lobby shows the instructions for the test's types; back keeps name; Start shows the first question with the counter at 1 of N. player-ui: start, PDF link, retake. results-ui: pass.
- API suites (v3, test, types, groups, schedule): pass.

## 2026.11.18-1440 — built locally, not deployed

Changes
- Question bank: one list of banks. Each row: Edit questions, Launch, Copy link, Export. The separate Tests tab is removed.
- Edit questions uses the Live quiz editor cards for the bank (same types, pictures, matching, move, shuffle, duplicate, delete), with category and difficulty per question.
- Launch: the test settings for the bank (title, seconds, opens/closes, draw rows, groups, Accepting attempts). Copy link copies the player link only.
- Export a bank as JSON (kind question-bank).
- Live quiz editor: "Copy to question bank" copies the questions with category = quiz title and difficulty Medium.
- Bank editor: "→ Live quiz" moves a question to a chosen live quiz (the quiz is saved first, then the question leaves the bank).
- No "Copy code" button anywhere (question-bank tests and self assessment). The self-assessment link stays.
- Fix: the picture box in the bank editor saves (the earlier failure was the test's mouse position, not the app); bank unsaved-changes flag no longer trips after a save or load.

Checks
- API suites (v3, test, types, groups, schedule, fair): all pass.
- Browser: ql-flow (bank create, save, Launch, link, export, copy quiz to bank, move to live quiz): passes. bank-types (all five question types save and reload): passes. results-ui and player-ui: pass. sa-ui at 1366 and 1920: pass.
- Not done: banks-ui.cjs tested the removed Tests tab and is retired; ql-flow.cjs replaces it. Not deployed.

## 2026.11.18-1002 — built locally, not deployed

Changes
- Practice is renamed Self Assessment everywhere a person reads it: the Results tab, the library switch and filter, the copy-link and code buttons, the player page (pill, title, buttons, messages), the report page title and CSV labels, and the emails. Internal names and the ?practice= link stay the same, so existing links still work.
- Results > Self assessment: one list with one line per quiz (taken, finished, last activity). Icon buttons: 📄 open report, ⬇ download the combined report for all attempts of that quiz, 🗑 delete all results for that quiz (after confirmation). Copy link removed from this page. Retake requests sit in a card above the list.
- Question bank > Questions: one column like the Live quiz editor. Type buttons use the same segmented control; fields are the shared input styles.

Checks
- Browser (1366 and 1920 px, data routed to sample results): tab name, one row per quiz, no Copy link, retake card above; question-bank Questions in one column; no page errors.
- Regression: banks, results, player flow and the API suites pass.
- Not done: the question cards in the bank are still list rows (add and delete only, no inline editing like the Live editor cards); the Tests tab and page header still differ from the Live editor.

## 2026.11.18-0933 — built locally, not deployed

Changes
- Question bank is organised as topic banks (for example Excel, Safety). Each bank has its own categories, questions and tests. Create, rename and delete banks; a bank with tests cannot be deleted.
- Draw rule: each draw row has a category, a fixed difficulty (easy, medium or hard) and a count. Every player gets the same counts with different questions.
- Test codes: 10 characters, random letters and digits, no look-alike characters. Each email can take a test once.
- One Join box on the home page for live games (6 characters), practice quizzes (8 characters) and question-bank tests (10 characters). The server works out the type from the code length.
- Practice code is shown beside the practice link in the library.
- Tests list inside each bank: Edit any test, Copy code, Copy link, and an "Accepting attempts" toggle that stops new attempts.
- Players: finished screen has a feedback PDF (score, breakdown by category and difficulty, each question with the answer, correct answer and rationale). Second start offers "Ask the host for a retake".
- Results: the Question-bank tests tab shows retake requests (Approve / Decline) and a summary per test (taken, finished, average, categories, difficulties, player scores). No per-question answers.
- Live game, Worker name and wrangler.toml unchanged.

Checks
- API: new-flow suite passes (topic banks, codes, Join lookup, draw rule, one attempt per email, retake request and approval, PDF, summary-only results, accepting toggle, bank delete rule). Types, groups and schedule suites pass on the topic-bank model.
- Fairness: 20 simulated players on one test get the same category and difficulty mix, with different questions.
- Browser at 1366 px: bank bar, test Edit and accepting toggle; Results question-bank tab with summary and retake list; player flow from the Join box to start, PDF link and retake request. No page errors.
- Not checked: the new screens on a phone (the user uses desktop).

## 2026.11.17-1840 — built locally, not deployed

Changes
- Question-bank test report opens as its own page with a ← Back button (same pattern as live result reports), and Back returns to the Question-bank tab.

Checks
- Browser (1366 px): Open -> report page with Back; Back returns to the Question-bank tab; no page errors.

## 2026.11.17-1835 — built locally, not deployed

Changes
- Results page has three tabs: Live quiz contests (past games), Question-bank tests (per-test reports open in place), Practice (Practice reports, Retake requests, Practice attempts).
- Question-bank screen: the Results tab is removed; Questions and Tests remain.
- Live game, Worker name and wrangler.toml unchanged.

Checks
- Browser (1366 px): three Results tabs; question-bank report opens with player cards; Practice holds three sections; question-bank screen shows two tabs; no page errors.

## 2026.11.17-1830 — built locally, not deployed

Changes
- Question-bank screens laid out for desktop: editor and bank list side by side; tests form and test list side by side.
- Tab labels shortened to Questions, Tests, Results.
- Results: one card per player (score, status, answers folded away), in a grid.
- Results page: question-bank tests newest first, five at a time with Show all; Open results jumps to the test.
- Fixed: the status pill reused the host's .live layout class and stretched to full screen height; renamed.
- Live game, Worker name and wrangler.toml unchanged.

Checks
- Desktop (1366 px) screenshots of Questions, Tests and Results; no page errors.
- Phone width was not re-checked in this build (desktop is the priority).

## 2026.11.17-1822 — built locally, not deployed

Changes
- Question-bank tests: optional start and end time per test (India time). Players can start only inside the window; before and after messages show the time. Switching a test off still closes it.
- "Past games & practice" renamed to "Results" (menu and heading). Question-bank test results appear there (no group shown).
- Question-bank screens use the site's card and list styles. Fixed: the 1535 build had dropped the question-bank styles.
- Live game, Worker name and wrangler.toml unchanged.

Checks
- Schedule rules (12 checks): before, inside, after, switched off, no window, bad windows refused.
- API suites: test 28/28, groups 9/9, types 12/13 (the one is leftover test data).
- Browser (390 px): Results page renamed and shows the question-bank card; question-bank screens open from the menu with the schedule fields.
- Not yet checked in a browser: the player page messages for a test that has not opened or has ended (API checked only).

## 2026.11.17-1535 — built locally, not deployed

Question-bank tests moved into the host app, so they have the same menu header as the other pages.

Changes
- Menu item "Question-bank tests" opens inside the host app (`/host?view=qbank` also works).
- `/qbank.html` now redirects to `/host?view=qbank`.
- No change to the live game, the back end or the player test page.

Checks
- Browser (390 px): menu -> question-bank opens; tabs switch; deep link works; old URL redirects; no page errors.
- Menu header and build footer shown.

## 2026.11.17-1526 — built locally, not deployed
Status: built locally, not deployed. Git commit is the source of truth for this build.
- Question-bank test added as a separate type (host page `/qbank`, player page `/qtest?t=ID`). The live game workflow is unchanged.
- Question bank: five question types (multiple choice, true/false, typed answer, matching, picture), each with a category and a difficulty.
- Tests: a balanced draw by category and difficulty, a timer for each question (checked on the server), one attempt per email.
- Access: the host can pick groups for a test (same as the live quiz). With no group chosen, anyone with a work email can take it. Matched by email only.
- Results: host only, with each question's category, difficulty, type and result.
- Host menu: "Question-bank tests" link.
- Checks: 13 API checks across all five types; 9 group-access checks; timeout check; browser checks for the player pages (text, match, picture) and the host editor. One earlier check fails only because of test data.
- Not yet checked: the live site, the host's test builder on a phone, and the answer-visibility question for the live game (see REQUIREMENTS.md).

## 2026.11.13-1618 — previous benchmark (live until the next build is deployed)
Status: built for deploy.
- The live page profile list shows the shared defaults (under "Shared defaults (admin)"), so hosts can pick and test them.
- The admin can share any of their profiles with all hosts ("Share with hosts"). A default profile is shared as the shared default.
- Games start with the host's own default, else the admin's shared default. Until the admin shares a profile, hosts with no profile get no music.
- Checks: profile test passes. Not yet checked: the live page in a browser as a host, and the live site.

## 2026.11.13-1612
Status: deployed earlier.
- Only the admin adds, edits or removes music and sounds (uploads, renames, delete, tick boxes). Hosts see the library and can use any track or sound in their profiles.
- Shared default profiles: the admin creates and edits them. Every host sees them under "Shared defaults" and can Copy one into their own profiles, then edit the copy.
- Games start with the host's own default profile. If the host has none, the admin's shared default starts the game.
- Checks: a host's upload, shared-profile create and shared-profile edit are refused (403). A host can copy a shared profile. The admin can create one. Profile test passes. Not yet checked: the host page in a browser for hosts, and the live site.

## 2026.11.13-1452
Status: deployed earlier.
- Home page redesigned to match the host pages: novintiX header and colours. Two cards: Join (game code box) and I'm the host (sign-in). Stacks on phones.
- Checks: the home page renders at desktop (1280) and phone (390) widths with no sideways scrolling. Not yet checked: the live site, and joining from the home page box.

## 2026.11.13-1407
Status: deployed earlier.
- The join link is a hyperlink labelled "Join: <quiz title> (code <ROOM CODE>)" on the host page and the dashboard.
- The copy button puts a hyperlink on the clipboard, so it pastes as a clickable link where HTML is kept. Other places get the label and the URL.
- Checks: the dashboard shows the labelled link in a browser test. Not yet checked: the host copy button (clipboard needs a real browser session) and the live site.

## 2026.11.13-1323
Status: deployed earlier.
- The single shared sound list is split into three. Each Random picker has its own list, shown under it in the profile editor: countdown, question open, time up.
- Question open and time up can now use different sounds, set separately. Time up still avoids the question-open sound within the same question.
- Checks: a real game with question-open list = MP3 clip and time-up list = OGG clip. Question open always played the MP3 and time up always played the OGG, in two runs. Not yet checked: the live site.

## 2026.11.13-1238
Status: deployed earlier.
- When question open and time up are both Random, time up picks a different sound from the one played at question open for that question (if the pool has more than one sound).
- Checks: a real game with two different uploaded clips (MP3 and OGG) in the pool. Question open and time up played different clips in two runs. Not yet checked: the live site.

## 2026.11.13-1217
Status: deployed earlier.
- Random sounds: each profile has a "Sounds Random may pick" list (Tick and your sound effects). Empty = all. Used by the countdown, question-open and time-up Random.
- Fixed: the random countdown picked only Tick and never your sound effects.
- Checks: a real game with Random countdown and a pool of one uploaded clip plays that clip every second, with no Tick. The profile test passes. Not yet checked: the live site.

## 2026.11.13-1203
Status: deployed earlier.
- Tabs removed. One audio list in the Music library. Each file has Music and Sound effect tick boxes, and both can be ticked. Upload choices are set with the boxes next to the Add button.
- Track choices and the Random pool list files ticked Music. Countdown, question-open and time-up choices list files ticked Sound effect.
- Built-in sounds removed except Tick. The drum, buzzer, chime and others are gone. Random picks Tick or your uploaded sound effects.
- Sound effects have no length limit. Only size applies: 1 MB for a sound effect, 5 MB for music.
- Checks: the uploaded clip was saved with Sound effect ticked and Music not ticked. The timeout game ticks every second and stops the question music at time up. The profile test passes. Not yet checked: the live site.

## 2026.11.13-1150
Status: deployed earlier.
- Sound effects have no length limit. Only the 1 MB upload size applies. Long clips overlap the next tick.
- Random for the countdown, question-open and time-up includes Tick, the built-in sounds and uploaded sound effects.
- Labels: "Clock tick" is now "Tick".
- Time-up label no longer says "at least 2 seconds".
- Checks: Music library browser test passes. Not yet checked: a long sound effect in a live game, and the live site.

## 2026.11.13-1149
Status: deployed earlier.
- Music library has two tabs: Music and Sound effects. Sound effects are short clips: 2 seconds or less and up to 1 MB, up to 50 clips. The host page checks the length before upload; it never plays them.
- The countdown and the question-open and time-up pickers list the uploaded sound effects too. Random can pick built-in sounds and sound effects.
- The countdown ticks every second for the whole question. The last-10-seconds window is removed.
- Question music plays for the whole question. It no longer stops at 10 seconds.
- Built-in sounds are unchanged.
- Checks: real game (timeout): question music starts, ticks every second from 3 s to 14 s, fades out before the buzzer at 15 s, and no music after. An uploaded sound effect plays once per second as the countdown. Profile and library browser tests pass. Not yet checked: the Sound effects tab clicked by hand, and the live site.

## 2026.11.13-1119
Status: deployed earlier.
- Pretty join link: /<quiz-title>/<ROOM CODE>, for example /diwali-quiz-2026/B29ENA. The code decides the game; the title is for reading only. Old /play?room= links still work.
- The host page and dashboard show and copy the new link.
- Checks: in the dev server, the link returns the join page with the code filled in (headless browser). Not yet checked on the live site.

## 2026.11.12-1431
Status: deployed earlier.
- Library tracks fade in and out over 0.5 seconds. Only tracks fade; the short sounds do not.
- The time-up sound waits for the track's fade-out, so the two never overlap.
- Random countdown: one sound is chosen per question and repeated every second until time is up.
- Random question music: each profile can choose which library tracks Random may pick (the "Random pool" list in the profile editor). All ticked is the same as all tracks. Leaderboard and final Random still use the whole library.
- Fixed: question music no longer restarts after time-up.
Checks: real game with a timeout (question music stops at 5.1 s, countdown repeats one sound, buzzer at 15.1 s, no music after) and with every player answering (buzzer at 5.9 s, no music after). Profile checks pass. Library API checks: the local test library had reached its 100-track limit, so uploads were refused. This is a test-setup issue, not a code change. Track fades are not yet heard on a real speaker; the test logs when sounds are scheduled.

## 2026.11.12-1404
Status: deployed earlier.
- Music stops when the last 10 seconds of a question start. The countdown sounds play alone.
- The time-up sound plays once, when time runs out or when every player has answered.
- Fixed: the question music restarted for a moment after time-up. It no longer does.
- Verified in a real game: question music stops at 5.1 s, countdown ticks 5.1–14.1 s, buzzer at 15.1 s, no music afterwards. When all players answer early, the buzzer plays at once and no music restarts.

## 2026.11.12-1316
Status: deployed earlier.
- Random option for: last 10 seconds (a different sound each second), question open, during questions (a random library track per question, kept through reveal), and time up.
- New sounds: Woodblock, Pluck (countdown); Gong, Sparkle, Whoosh, Fanfare (question open); Gong, Buzzer, Drum roll, Warning siren, Fanfare (time up).
- New setting: Sound when time is up (2+ seconds), default None.
- New public route `/api/music/ids` for the Random library choice.
- Verified in a real game: random countdown sounds each second, chime at question open, buzzer at time up, a library track during the question, four leaderboard tones.

## 2026.11.12-1258
- Fixed: the countdown clock froze because the dashboard re-sent the same state on every redraw. The Clock tick in the last 10 seconds now plays each second.
- Verified in a real game (host, player and dashboard): Clock tick 5–14 s, Bell at question open, four leaderboard tones.

## 2026.11.12-1236
- Music library page: Play / Pause / Stop previews a track on that page only. It stops when the host leaves the page.
- Live quiz page (`/host?room=…`): no preview controls and no sound; the host page loads no sound engine.
- Checks: music-library-ui, music-board-control, music-profiles, music-autostart, lib-preview, framed-silent, host-reports all pass.

## 2026.11.12-1115
- The host page embeds the live dashboard in an iframe. That embedded copy started the music when a game was running. It now stays silent; a dashboard opened on its own still plays.
- Checks: music-board-control, music-autostart, music-library-ui, music-profiles pass; framed-silence check passes.

## 2026.11.12-1107
- Dashboard sound file renamed to `/dashboard-sound.js` (was `/music.js`). Old browser copies of `/music.js` were still playing on the host page; a renamed file cannot be served from that stale cache.
- Host page loads no sound file.

## 2026.11.12-1053 — clean music build
Status: live at deploy 4ab13fc8-fa90-4feb-86bf-aa6a5f5f507b, but the host page still played in browsers that had cached the old /music.js.
- Host page loads no music engine: it cannot make sound.
- Music plays only on the dashboard, when the "Music on for this game" switch is on.
- Music choices: No sound or the host's uploaded library tracks.
- Countdown sounds: No sound, Clock tick, Heartbeat. Start sounds: No sound, Chime, Bell.
- Edit popup shows profiles only; music files are added on the Music library page.
- Built-in synth tracks, their instruments and the preview feature are removed.
- Checks run against the dev server: music-autostart, music-board-control, music-library-ui,
  music-profiles, music-library-api, host-reports, avatar-test, board-avatar, e2e, history-report,
  practice-e2e — all passed.

## Earlier deployments (for reference)
- Deploy at 2026-11-12 10:51 IST, Cloudflare version 340238b4-50f7-4279-8476-fab114f22d99: this uploaded
  the previous (pre-clean) files, because the new files had not been extracted into the deploy folder.
  Superseded by 2026.11.12-1053.
