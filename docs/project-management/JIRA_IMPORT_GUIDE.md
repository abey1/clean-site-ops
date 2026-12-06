# Jira JSON import guide

Import `jira_import.json` into a Jira Cloud Free, company-managed Scrum project. The file follows the JSON external system importer at https://support.atlassian.com/jira-cloud-administration/docs/import-data-from-json/. Do not import it until the two placeholders below are replaced. This guide does not create Jira issue keys or sprint ids.

The live import uses the existing space key `SCRUM` on `bruckabey.atlassian.net`, board `1`. The reporter is `5faf4c0414da2600685bd5b8`. Those values are already in `jira_import.json`. The work item list uses the key `issues`, which is the key this site's importer reads. The sample file still has no board id, so do not import it onto this board.

## Files

| File | Use |
| --- | --- |
| `jira_import.json` | Full backlog: 19 epics, then 144 Release 1 stories, then 18 deferred stories. |
| `jira_sample_import.json` | Disposable test import. Project key CLNTEST. |
| `jira_dependencies.csv` | Every story dependency, including pairs that are not Jira Blocks links. |
| `SPRINT_PLAN.md` | Sprint objectives, order, capacity, migrations, and acceptance. |
| `DEVELOPMENT_SEQUENCE.md` | Release 1 order and the resolved planning cycles. |
| `JIRA_IMPORT_VALIDATION.md` | Counts from the generation check. |

## How the requested fields are represented

The JSON importer has no CSV columns. These are the supported properties used instead.

| Requested field | JSON |
| --- | --- |
| Work item ID | `externalId`. Story ids such as `AUTH-001`. Epic ids such as `EPIC-AUTH`. These are import ids, not Jira keys. |
| Work type | `workType`, with the same value copied to `issueType` for the older importer name. Epic or Story. |
| Parent | Epic Link custom field. There is no `parent` property in the JSON specification. Stories set `fieldName` `Epic Link`, `fieldType` `com.pyxis.greenhopper.jira:gh-epic-link`, and `value` to the epic `externalId`. Epics are listed before stories. Each epic also sets Epic Name (`com.pyxis.greenhopper.jira:gh-epic-label`). |
| Summary | `summary`, starting with the original id, for example `AUTH-001 — A prospective owner registers an account`. |
| Description | `description`. The original classification, actor, priority, status, description, source, entities, components, database role, tenant context, dependencies, subscription note, and questions are kept, followed by the sequence, sprint, original priority, points, estimate, fix version, epic, and migration note. |
| Priority | `priority`, using the Jira names below. |
| Status | `status` is `To Do` for every epic and story. Foundation present is not Done. |
| Story Points | Custom field `Story Points`, type `com.atlassian.jira.plugin.system.customfieldtypes:float`. Deferred stories have no points. |
| Original Estimate | `originalEstimate` in ISO-8601, such as `PT10H`. One story point is two hours. Deferred stories have no estimate. |
| Labels | `labels`: `release-1` or `release-2`, `deferred` when deferred, `foundation-present` or `not-started`, `p0`–`p3`, `epic-auth` and the other epic codes, `sprint-01`–`sprint-33`, and `seq-001` onward for Release 1. |
| Fix Version | `fixedVersions`, backed by project `versions` named `Release 1` and `Release 2`. |
| Sprint | Custom field `Sprint`, type `com.pyxis.greenhopper.jira:gh-sprint`. `state` is `FUTURE`. `rapidViewId` is null until you replace it. Deferred stories omit this field. |
| Dependencies | Top-level `links`. `Blocks` means the source must be done before the destination. `Relates` is used for the registration pair and the business-closure pair so those links cannot form a cycle. |

## Priority mapping

| Original priority | Jira priority |
| --- | --- |
| P0 | Highest |
| P1 | High |
| P2 | Medium |
| P3 | Low |

## Before the import

1. Create the company-managed Scrum project only if you want the board to exist first. The importer can also create CLN from the file. The board is required before sprint objects can be attached.
2. Confirm the work-type names are Epic and Story, and the initial status is exactly `To Do`.
3. Confirm a custom field named `Story Points` exists. A company-managed Scrum project creates it. If the field on your site is named `Story point estimate`, change `fieldName` to that name and `fieldType` to `com.pyxis.greenhopper.jira:jsw-story-points` before import.
4. Enable time tracking. Otherwise the importer ignores `originalEstimate`.
5. Use a site-admin account. Jira Free includes the JSON importer. No marketplace app is required. If the new import screen hides JSON, switch to the old experience.

## Replace the account id

Call:

`GET https://<your-site>.atlassian.net/rest/api/3/myself`

Use the `accountId` value. In both JSON files, replace every `REPLACE_WITH_ATLASSIAN_ACCOUNT_ID` with that id. Do not invent one. The same value is the user `name` and the work item `reporter`.

## Replace the board id

Open the Scrum board for CLN, or create the project and its board first. Then call:

`GET https://<your-site>.atlassian.net/rest/agile/1.0/board?projectKeyOrId=CLN`

Use the numeric `id` of the Scrum board. That id is `rapidViewId`. In `jira_import.json` and `jira_sample_import.json`, replace `"rapidViewId": null` with that number. Do not guess it.

For the sample, create CLNTEST first and use that board's id in `jira_sample_import.json` only.

FUTURE sprints do not need start or end dates. Leave the dates out.

PowerShell, after you have copied the file and chosen the id:

```powershell
(Get-Content -Raw .\jira_import.json).Replace('"rapidViewId": null', '"rapidViewId": 123') | Set-Content -Encoding utf8 .\jira_import.json
```

Replace `123` with the id from the board response.

## Test with the sample

1. Import `jira_sample_import.json` into an empty project, key CLNTEST.
2. Settings, System, External System Import, JSON, choose the file, Begin Import.
3. Confirm two epics exist, TEC-003 and TEC-002 are under Technical enablers, and AUTH-013 and AUTH-004 are under Authentication.
4. Confirm TEC-003 blocks TEC-002 and TEC-003 blocks AUTH-004.
5. Confirm the sprint `Sprint 01 — Foundations` or `Sprint 02 — Sign in` is FUTURE on the CLNTEST board and contains the matching story.
6. Download the import log if a story has no epic or no sprint.
7. Delete the CLNTEST project before the full import. The sample uses the same external ids as the full file.

## Import the full backlog

1. Import `jira_import.json`.
2. Expect 19 epics and 162 stories. None are Done.
3. Filter `labels = deferred`. Those 18 stories have fix version Release 2 and no sprint.
4. Filter `labels = sprint-01`. Those stories are the first sprint, in the order in `SPRINT_PLAN.md`.
5. Download the detailed log. A skipped custom field is named in that log.

## When the JSON importer cannot attach a field

### Epic hierarchy

The supported mapping is the Epic Link custom field above, not a made-up `parent` property. If the log says the epic link was skipped, company-managed Jira can still set the parent after the keys exist. Find the epic with JQL such as `project = CLN AND issuetype = Epic AND summary ~ "Authentication and account access"`. Find its stories with `labels = epic-auth`.

For each story key, as a site admin:

`PUT /rest/api/3/issue/{storyKey}`

```json
{ "fields": { "parent": { "key": "CLN-1" } } }
```

Use the real epic key from the search. If `parent` is rejected on this project, set the Epic Link custom field instead. Its numeric id comes from `GET /rest/api/3/field` where `name` is `Epic Link`. This REST call works on Jira Free.

### Sprint creation

If the log skips the Sprint field, leave the stories in the backlog and use the second-stage procedure below. The `sprint-01` labels are already on the stories.

### Issue links

`links` is supported. If a link is skipped, create it with:

`POST /rest/api/3/issueLink`

```json
{
  "type": { "name": "Blocks" },
  "inwardIssue": { "key": "CLN-20" },
  "outwardIssue": { "key": "CLN-10" }
}
```

The outward issue blocks the inward issue. Source and target external ids are in `jira_dependencies.csv`. Look the stories up by their summaries. Do not add a Blocks link for rows whose link type is `Sequenced without a Blocks link` or `Relates`.

## Second-stage sprint assignment

Use this when `rapidViewId` was not available at import, or the Sprint field was skipped.

1. Get the board id from `GET /rest/agile/1.0/board?projectKeyOrId=CLN`.
2. Create each sprint as future work. Omit dates. A sprint created this way is FUTURE.

`POST /rest/agile/1.0/sprint`

```json
{ "name": "Sprint 01 — Foundations", "originBoardId": 123 }
```

Repeat for every sprint name in `SPRINT_PLAN.md`. Save the sprint id returned by Jira. Do not invent it.

3. Find the stories: `project = CLN AND labels = sprint-01`.
4. Add them to that sprint:

`POST /rest/agile/1.0/sprint/{sprintId}/issue`

```json
{ "issues": ["CLN-12", "CLN-13"] }
```

The backlog can do the same without a script. Create the sprint on the board, filter by the sprint label, select the issues, and move them to that sprint. Both paths work on Jira Free.

Do not put deferred stories into a sprint. They have no `sprint-` label.

## After import

Leave every imported story in To Do. Foundation present means the table exists. The application behaviour is not implemented.

Do not start TEC-003 until this plan is approved. That story is the first implementation task.
