# ShakeFix in 13 screens: one bug, from report to everyone told

Live on a Jira Cloud site, 13 Dec 2026. Read the screens in order; each caption is the hook.

1. **A patient reports a wrong dose.** "My medication list says warfarin 3 mg. My doctor prescribed 2.5 mg." It lands in Jira with the screen, the component, the build and the session. (`01`)
2. **ShakeFix says what to do next.** No reading needed: "A person must approve this fix." (`02`)
3. **The AI fix is held.** It edits `ProductPrice()`, and 3 other screens draw that file. HOLD, with the rule spelled out. (`03`)
4. **Here are the 3 other screens.** The blast radius map from the screen the user saw, through every file, to every screen a change would reach. (`04`)
5. **554 saw it and never said a word.** Confirmed by replaying the fix on exactly what each session saw. (`05`)
6. **Every number on one card.** Files a fix may touch, the gate, silent victims and the notice task. (`06`)
7. **Risk, scored by a rule.** A radar of 6 axes: 56, MEDIUM RISK. No AI judgement. (`07`)
8. **For the lead: the one thing to do.** Triage picks the most urgent bug: "Tell 290 customers". (`08`)
9. **Every reported bug, worst first.** Ranked by a fixed rule: a wrong dose outranks a wrong price. (`09`)
10. **Where the release is stuck.** The pipeline names the bottleneck. (`10`)
11. **Your release, on Autopilot.** Policies and deadlines, across all projects. (`11`)
12. **Guardrails no one can turn off.** A HOLD is never auto-approved. Notices are never sent by the app. (`12`)
13. **Set up in 4 steps.** A checklist shows what's done. (`13`)
