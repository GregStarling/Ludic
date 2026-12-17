# Independent review, 2026-12-17: second look at the first milestone

Five new reviewers, each working in its own copy of the repaired code. Status of each finding is kept in the checklist, not here.
The first review is in [2026-12-16-milestone-review.md](2026-12-16-milestone-review.md).


## scope and evidence

Verdicts:  C-011:not_met C-018:not_met C-019:met

- 0.0 blocks_item C-011 In Stages 5, 6 and 7 scope-check does not report unlisted files, and does not say so
- 0.1 blocks_item C-018 A reopened playtest criterion closes with a playtest recorded before going back, or with the old one plus any other file
- 0.2 blocks_item C-018 Upgraded projects accept exactly the same old test file after going back
- 0.3 serious C-018 Writing the same path another way gets around the old-evidence check
- 0.4 serious C-018 A check result from before the latest going back is accepted, also for a criterion that was not finished at that moment
- 0.5 minor C-018 Documentation says finished criteria need new evidence, but design and document evidence can be repeated word for word
- 0.6 serious C-011 On a frozen list an item can be renamed and widened with no reason and no record, while CONTENT.md says every scope change is in the decisions
- 0.7 serious C-011 Payments or leaderboard code written into a listed file is not reported, but the handbook says it is
- 0.8 serious C-011 New game files in any folder named build, dist, Library, Temp, Logs or similar are never reported, at any depth
- 0.9 minor C-011 A damaged content-files.json makes scope-check and probe stop with a raw JavaScript error, while check says clean
- 0.10 minor C-011 The handbook still says scope checking is for Stages 1-4
- 0.11 minor C-019 Untitled items from the old bug are shown as "undefined" after an upgrade
- 0.12 minor C-019 The message says to defer an item, but --status deferred leaves it due
- 0.13 minor C-019 A forgotten ID or stage gives "undefined" or "NaN"

## style

Verdicts:  C-001:not_met C-002:not_met C-012:not_met

- 1.0 blocks_item C-001 S08-C2 can be completed with three empty direction files
- 1.1 blocks_item C-001 North-facing sprites named *_n.png skip the palette check without any notice
- 1.2 blocks_item C-012 Photoshop files used as game textures are never checked, and style-check calls them passed
- 1.3 blocks_item C-012 Large .aac, .avif and .m4v files are invisible to the asset check
- 1.4 blocks_item C-002 Many ordinary text sizes below the minimum are missed, and the result says passed with nothing listed
- 1.5 serious C-002 Text sizes are read as the wrong number: .5rem as 80 px, "1.5em" as 1.5 px, "5vw" as 5 px
- 1.6 serious C-002 style-check hangs on a single-file HTML game with an embedded image
- 1.7 serious C-001 style-check says "passed" for a picture that it could not measure, against the handbook
- 1.8 serious C-001 "palette_tolerance": "any" makes every image fail, also one that matches exactly
- 1.9 serious C-001 Answers written under the questions are still reported as "without an answer"
- 1.10 serious C-002 Commented-out font sizes are reported
- 1.11 minor C-001 pixel_scale passes art whose drawn pixels are too large
- 1.12 minor C-001 pixel_scale reports differences in fully see-through pixels that nobody can see
- 1.13 minor C-002 A general loudness rule placed first silently switches off the stricter rule after it
- 1.14 minor C-002 min_contrast silently skips named colours, rgba() and 8-digit hex
- 1.15 minor C-001 null switches off max_peak_db and min_contrast without being reported as undecided
- 1.16 minor C-001 Two mistakes in STYLE.json give internal JavaScript errors
- 1.17 minor C-012 Valid SVG, TIFF, AIFF and M4A files are described as possibly damaged
- 1.18 minor C-012 Assets in any folder named build, dist, Library, Temp, Logs or ludic are left out without a notice
- 1.19 minor C-001 ludic help does not show run-check --kind style or assets

## assets

Verdicts:  C-003:not_met

- 2.0 blocks_item C-003 Third-party code in plain source files is never reported, and cannot be recorded by name
- 2.1 blocks_item C-003 Correcting 'made' to 'downloaded' keeps the licence 'own work', which is then published
- 2.2 blocks_item C-003 An approval stays valid when the recorded origin or licence changes
- 2.3 serious C-003 assets-scan stalls for minutes on ordinary one-line data files and locks out other agents
- 2.4 serious C-003 Assets in folders named build, dist, Library, Obj, Temp, Logs or ludic are skipped at any depth
- 2.5 serious C-003 Recording a folder silently deletes the records inside it, including licences, proof and approvals
- 2.6 serious C-003 S09-C3 can be completed with an old pass after a person rejected the asset, and nothing warns
- 2.7 serious C-003 A plugin or folder inside another one reads 'changed after it was recorded' straight after recording
- 2.8 serious C-003 Files that the system or engine adds cancel the approval of a folder or plugin
- 2.9 serious C-003 Assets that are symbolic links are invisible to the check
- 2.10 minor C-003 assets-check reports 'passed' for a folder that does not exist or has no Ludic project
- 2.11 minor C-003 The check does not notice an installed package changing within its version range
- 2.12 minor C-003 Placeholder licences and proofs count as real ones
- 2.13 minor C-003 The AI disclosure says nothing was generated when an incomplete generated asset was left out
- 2.14 minor C-003 Some commands save nothing, or ignore an option, without saying so
- 2.15 minor C-003 A PDF licence file is copied into the third-party notices as unreadable bytes
- 2.16 minor C-003 Help and the Stage 9 page leave out the asset check that S09-C3 needs

## core

Verdicts:  C-009:met C-017:met C-020:met C-022:not_met C-036:met C-037:met C-038:met C-043:cannot_tell C-061:met C-083:met C-084:not_met C-085:cannot_tell C-086:cannot_tell

- 3.0 blocks_item C-022 Checkpoints and restores fail with a raw file error while agents write records
- 3.1 blocks_item C-084 An absolute --ref is saved in STATE.json and the evidence breaks when the project moves
- 3.2 serious C-017 Scorecards are never saved, though Studio and the handbook say they are
- 3.3 minor C-022 Scaffolding into a folder with a .gitignore adds no ignore rules and says nothing
- 3.4 minor C-061 Scaffolding an engine after tuning leads to advice that would delete the tuned values

## Blender

Verdicts:  C-103:not_met C-104:not_met

- 4.0 blocks_item C-104 A damaged .fbx is reported as passed although its animations, materials and textures are gone
- 4.1 serious C-103 For Unreal, movement made by an animated modifier or cloth is frozen and the export says passed
- 4.2 serious C-103 Unity and Unreal clips are wrong when the rig's animations are on NLA tracks, and the advised fix does not work
- 4.3 serious C-103 The animation of a hidden or deleted object is given to the character, and nothing says so
- 4.4 serious C-103 Action names that contain | give a false 'animation-lost', with the advice to delete the animation
- 4.5 serious C-103 Every rigged character with Shade Auto Smooth fails, and the advised fix cannot be done
- 4.6 serious C-103 A height picture used through a Bump node is exported to .glb as a normal map, and the export says passed
- 4.7 serious C-103 Round parts turned by a constraint or driver stand still in the file, and the export says passed, when the turn fits their symmetry
- 4.8 serious C-103 Visible hair and Grease Pencil drawings are left out without a word
- 4.9 serious C-103 Rigid-body movement and keyed visibility are not noticed, although the handbook says differences are findings
- 4.10 minor C-103 Some findings and errors give advice that does not solve the problem
