# The ShakeFix Rovo agent answering in Rovo chat (22 Dec 2026)

**Setup**
- **Site:** one-atlas-sdwq.atlassian.net, the production install with app version 3.39.0.
- **Issue:** PLAT-33512, the patient-portal demo bug.
- **How it was asked:** we pressed **Ask ShakeFix** in the issue panel. That opens Rovo chat with the ShakeFix agent and the question "Who else saw the bug in PLAT-33512 without reporting it? Show the draft notice."

**What the agent answered** ([rovo-shakefix-answer.jpg](rovo-shakefix-answer.jpg))
1. "Silent victims: 554 simulated sessions saw this bug and did not report it. 392 candidates were dropped by replay."
2. "20.9 patients an hour saw this bug (554 in 26.5 h, steady)."
3. "DRAFT Notice for Clinician Review." The draft quotes one sample patient's wrong dose (shown as 8 mg, prescribed 7.5 mg), the same rounding bug, and tells them to keep their prescribed dose.
4. "You can create the notice task from the ShakeFix panel." The agent does not send anything itself.

**Limits**
- One answer, recorded once.
- Every number in it comes from the tools, and it calls the sessions simulated, as its prompt requires (`resources/agent/prompt.txt`).
