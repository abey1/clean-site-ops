# Jira import validation

Checked by parsing the generated JSON and CSV against `REFINED_USER_STORIES.md` before this file was written.

| Check | Result |
| --- | --- |
| Epics | 19 |
| Stories | 162 |
| Release 1 stories in the sequence | 144 |
| Deferred stories without a sprint | 18 |
| Planned sprints | 33 |
| Planned points | 476 |
| Planned development hours | 952 |
| Jira links | 194 |
| Dependency rows | 202 |
| Stories marked Done | 0 |
| Sprint over 16 points or 32 hours | 0 |
| Blocks cycles | 0 |
| Unknown dependency targets | 0 |

Every story identifier in the requirements file appears once. Each story's description contains its original classification, actor, priority, status, description, source, entities, components, database role, tenant context, dependencies, subscription note, and questions.

Foundation present stories are status To Do. The database foundation is not acceptance of the story.

Deferred stories use Release 2, the label `deferred`, and no Sprint field.

`jira_import.json` uses space key `SCRUM`, reporter `5faf4c0414da2600685bd5b8`, and `rapidViewId` 1. No Jira issue key or sprint id is assigned in these files. The sample file has the same reporter and still has `rapidViewId` null.

The sample file contains EPIC-TEC, EPIC-AUTH, TEC-003, TEC-002, AUTH-013, and AUTH-004. Its project key is CLNTEST so a test import does not occupy CLN.

## Remaining blockers

No story is blocked by an open product question. The import itself waits on two values that only the Jira site can supply: the Atlassian account id used as reporter, and the Scrum board `rapidViewId`.

PRV-003 is postponed to Sprint 32. It is still Release 1 and is not a blocker for Sprint 01.

## First implementation task

TEC-003 — Add the API, worker, and PWA shells. It is sequence 1 in Sprint 01. Do not start it until this plan is approved.
