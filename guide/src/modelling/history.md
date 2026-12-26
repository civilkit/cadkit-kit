# The feature tree and history

Every part is a list of features, built in order from top to bottom. The feature tree shows that list. You can rename, reorder, suppress, delete and group features, step back in time with the rollback bar, and undo or redo any change. This chapter also explains what happens to later features when you edit an earlier one.

## The feature tree

The tree is the **Features** tab of the left panel. At the top it shows the part name (double-click it, or press F2 with no feature selected, to rename the part), the number of features, and a count of failed ones in red. Below that come fixed rows for the material, the Front, Top and Right planes, and the origin, then one row for each feature.

![The Features tab for a bracket plate: sketch rows tucked under their extrude and hole, a thread nested beneath the hole, a fillet, one failed hole row in red, and the rollback line at the bottom.](../img/feature-tree.png)

A row shows the feature's icon, its name, and its id (such as F4) in muted text. Some details:

- A sketch is tucked under the first feature that uses it. Click the chevron to open or close it. A thread sits under its hole.
- In a part made by an importer (SolidCraft, for example) the hidden plane, the sketch and the helper extrude that only serve one feature sit under that feature, so the list has one row per named feature. These rows start folded; open one with its chevron, select a row inside to reveal it, or let one fail and its parent opens. Your own planes and sketches are never folded this way. Your choice of open and closed is remembered for the part.
- A note such as "patterned by F7" marks a feature that a pattern repeats.
- A **failed** feature is red with the reason under it. A feature that only fails because an earlier one failed is muted and says "blocked by F3": click it to jump to the cause.
- An amber ! on a row is a warning. The feature still works. Hover for the text.
- A **suppressed** feature is dimmed and in italics.
- Hovering a row tints in the view what the feature made. Hovering a face in the view marks its feature's row.

Select a row with a click. Ctrl-click (Cmd on a Mac) toggles one more, and Shift-click selects a range. With a row selected, the rows that depend on it get a thin marker at the left edge.

### Search

Press **Ctrl+F** in the tree, or click the magnifier, to search features by name, type or id (for example `F62`, `revolve`, `lens`). Enter or Down goes to the next match, Shift+Enter or Up to the previous, and Esc clears the search.

### Row buttons

Hovering or selecting a row shows buttons on its right:

| Button (tooltip) | What it does |
|---|---|
| Select in viewport | Selects the faces the feature made (not for sketches and planes) |
| Edit | Opens the feature's Editor |
| Roll back to here | Moves the rollback line below this row |
| Hide (view only) / Show | Hides or shows what the feature made. Nothing is rebuilt |
| Suppress (rebuilds) / Unsuppress (rebuilds) | Suppresses or restores the feature. It shows a pause icon |
| Remove | Deletes the feature. It shows a trash icon |

When several rows are selected, the buttons act on all of them.

## One Undo for a feature you just made

When you make a feature and then change it in its panel, the changes you accept join the step that made it, so one **Undo** removes the feature, not just the last change. This holds while the panel of the new feature is still open and the feature is still the newest step in the History. It does not apply to a feature that was already in the tree and that you reopen, and it stops once something else has been done after the feature (another feature, a sketch edit, a material or document-field change) or a sketch is open. If the panel's changes are refused, the feature stays as it was first made and the refusal is shown.

## Face history

Turn on **Face history dots** (View ribbon tab, Show group) and every face that more than one feature acted on gets a small numbered dot. The number is how many features made or used the face: the one that made it, plus any fillet, chamfer, hole, shell or sketch that names it, or, for a surface, any trim, knit or thicken built on it.

Click a dot, or right-click it, to open the list. The entries follow the order of the feature tree and say whether a feature **made it** or **uses it**. Click an entry to open that feature in its editor. The list is read only: it never changes the part. Press Esc to close it.

You can also select one face and choose **History of this face** from its right-click menu (or the Select ribbon tab) to open the same list without the dots. Dots on the far side of the part are hidden, and the busiest 80 faces are marked on a large part.

## Rename

Select a feature and press **F2**, or choose **Home > Edit > Rename**. Type a name and press Enter. Esc cancels. An empty or unchanged name cancels. Renaming is one undo step. A generated name for a plane or a sketch, such as "Plane 10 from Front", keeps following its settings until you give it a name of your own.

## Suppress

Suppressing a feature builds the part as if it were not there, without deleting it. Select it and press **Ctrl+Shift+U**, click its Suppress button, or choose **Suppress / unsuppress** from the right-click menu. With a mix of suppressed and active features selected, they all become suppressed. If they are all suppressed, they all come back. Suppress a feature to see the part without it, or to find out which later features depend on it. Like any edit, a suppress that would break a later feature is refused and the model stays as it was.

## Delete

Select one or more features and press **Delete** or **Backspace**, or click its Remove button. A "Deleted F5" notice appears with an **Undo** button.

If a feature you did not select still uses the one you are deleting (a sketch used by an extrude, a seed used by a pattern), the delete is refused and the notice names what uses it, with a **Delete both** button that removes them together. You can also select them all first. Deleting is one undo step, and one Undo brings everything back.

When the thing you delete is a plane or a face that a sketch or a reference plane hangs on, the notice also offers **Keep dependents in place**. They hold their last position, marked with a warning, so later features keep building. To repair them, open the sketch or plane and attach it to a live plane or face.

## Reorder

Drag a row onto another row to move it there. A feature travels with the sketches tucked under it. A move is refused, with a short message, when it would put a feature before one it uses, for example before its own sketch. A Loft that you point at a later sketch is moved for you, and the app says "Loft moved after ...".

## The rollback bar

The **model is here** line in the tree marks how far the model is built. Drag it up between rows to see the part as it was at that point. Features below the line are greyed out and not built.

- Drag the line, or focus it and press Up, Down, Home or End.
- Click the **Roll back to here** button on a row to put the line below that row.
- Click **Roll forward** on the line, or choose **Home > Edit > Roll forward**, to return to the end.
- While rolled back, new features are added right after the line and the line moves past them.
- A sketch you start while rolled back previews on the part as it is at the line.

The rollback line is only a view. Every feature is still in the part. The line is not saved and is not an undo step, and reloading the part puts it back at the end.

## Folders

A folder groups neighbouring features under one collapsible row. It changes only the tree, not the order or the result.

1. Select two or more features that are next to each other.
2. Choose **Group into folder** (**Ctrl+G**, or **Home > Edit**, or the right-click menu).
3. Type a name. It starts as "Folder".

Click a folder to open or close it. Double-click it, or choose **Rename folder**, to rename it. A button on the folder row selects every face of the group in the view.

Drag a row onto a folder to put it at the end of that folder. Drag it onto a row in the folder to take that place, or onto a row outside to leave. Drag a folder header onto a row or another folder to move the whole folder. Folders do not nest.

| Right-click on | Choices |
|---|---|
| A feature | Edit, Roll back to here, Hide in the view / Show in the view, **Select its faces in the view**, **Select its bodies**, Add fastener to hole (on a hole feature or a pattern of holes), Group into folder (Ctrl+G), Remove from folder (when in one), Rename (F2), Suppress / unsuppress (Ctrl+Shift+U), Delete, **Collapse all folders** |
| A folder | Rename folder, Ungroup, Export folder geometry (STEP, STL, part file), Extract folder as a part, Delete folder, **Collapse all folders** |

**Select its bodies** selects the bodies the feature made that are still in the part (a body a later feature used up is not listed). **Collapse all folders** closes every folder but the one you clicked. **Export folder geometry** and **Extract folder as a part** take a folder out of the model as a file or a new document; see [Exporting](../files/export.md#one-folder-as-a-file). **Ungroup** removes the folder and leaves the features where they are. **Delete folder** deletes its features, with the same rules and Undo notice as Delete.

A folder action is refused when the rows are not neighbours ("Only features next to each other can be grouped; folders do not change the build order"), when it would put a feature before one it uses, when the name is taken, or when it would split another folder. Whether a folder is open or closed is remembered in your browser for each part; long parts start with their folders closed.

## Undo and redo

Every change is one undo step: a new feature, an edit confirmed in the Editor, a rename, a delete, a suppress, a move, a variable change, a folder action, or a whole drag. A drag is previewed first and only counts when you release it.

| Action | Keys | Where |
|---|---|---|
| Undo | Ctrl+Z (Cmd+Z) | Home > Edit |
| Redo | Ctrl+Shift+Z or Ctrl+Y | Home > Edit |
| Repeat last command |  | Home > Edit |
| Rebuild | Ctrl+B | Home > Edit |

Rebuild builds the part again from the document and shows "Rebuilt". Use it when something looks stale. The kernel does not keep a cache, so every build is a full rebuild.

**Repeat last command** runs the last command you ran again: the last feature you made, the last fillet, the last export, the last view. Press **Enter** to run it when nothing is in progress (no sketch open, no feature being edited, no dialog); the button has no other shortcut, and it says "No command has been run yet" until something has run. The command search itself is not remembered as a last command, and Repeat last command never becomes the last one either. The button is greyed out while the last command cannot run now.

**The History log.** Open the drawer (**View > Workspace > Toggle drawer**, or the backslash key) and choose **History** for a log of every edit. Filter by All, You, Agent (edits made through the MCP server, see [Agents and the MCP server](../automation/mcp.md)) or Failed. Click an entry to go back to that step: the later steps are undone, and Redo can bring them back. A "model is here" line shows where you are. Rejected edits appear in the log marked failed, so you can see what was refused (a new feature that is only refused while its panel is a draft is not logged). Each edit that changes later features also lists what it did to them: see [What an edit did to the later features](#what-an-edit-did-to-the-later-features).

Each open part (tab) has its own undo history. A part restored after a crash comes back without its undo steps. The browser backup follows Undo and Redo: if Undo takes the part back to the state of the file you last saved, the backup is removed, and if it takes a part you restored back to its restored state, the backup is rewritten to that state. Reloading and choosing **Restore** therefore no longer brings back an edit you had undone.

## Editing an earlier feature

Double-click a row, click its Edit button, or double-click one of its faces in the view (not while sketching). The Editor opens on that feature, with a live preview. Everything after it is rebuilt as you type.

If you open the feature's own sketch while its panel has changes you have not yet confirmed (a depth you typed, a flipped side), those changes are accepted first, as if you had pressed the tick, and a notice says "Your changes to the feature were kept before the sketch opened". If the feature refuses them, you get the one refusal notice, the panel stays open on the same values, nothing is added or changed, and the sketch does not open.

![The Extrude editor with the depth reduced to 2 mm: a note says the edit would break the rim fillet that comes later, and the Confirm tick is greyed.](../img/edit-breaks-model.png)

If you delete curves in a sketch and draw new ones, and a later feature's face or edge has a match that is not certain (a hole drawn somewhere else, say), the change is held and a card asks **Which one is it now?**. Choosing a match previews the part; **Use and apply** applies the sketch and the choice as one Undo step, and **Cancel** leaves the part as it was.

What happens to later features:

1. **The values still work.** Features keep referring to faces and edges by name (for example the top face of F2). Changing a depth, a radius or a sketch size keeps those names, so later features follow the change. A fillet on a box edge stays on that edge when the box grows.
2. **A name disappears.** If the edit removes or reshapes what a later feature points at (for example you delete the feature that made the face, or change a sketch so that an edge no longer exists), that later feature fails with "a face or edge it uses no longer exists".
3. **The app protects the model.** While you type, the preview shows the problem. If the draft would break the model, the tick is greyed out with "This change breaks the model (F5). Cancel or adjust." Holding Shift while you confirm tries it anyway. An edit that the kernel refuses is not applied at all: the model goes back to the last good result, the view returns to the model (also after a refused fillet or shell preview), and no History entry is left for a feature that only opened as a draft. You get "This edit was not applied; your model is unchanged", the cause and a list of things to try, and **Undo this change**, **Cancel edit** and **Select F5** buttons.

If you delete a sketch's lines and draw new ones, the later features look for the faces and edges they used. When exactly one face or edge can be what a feature meant, it takes it, and a message says how many were picked up again. **Undo** takes back the whole edit. When there is more than one candidate, or none, the edit is not applied, as above.

### What an edit did to the later features

Under an edit in the History log, a **Later features** list shows what the edit did to the features after it, and a chip on the entry counts them ("4 rebuilt differently", or "later feature untouched" when nothing changed). Each later feature reads one of:

- **rebuilt differently**: the faces it made are not the same as before the edit;
- **no face changed**: none of the faces it made changed;
- **reference moved** or **lost a reference**: what it was attached to moved or went away, where the app can tell.

This is **inferred from the rebuilt result**, comparing the faces before and after; it is not an exact check of each feature. "No face changed" is not a promise that the feature is identical, and a change the faces do not show can be missed. Sketches and planes have no faces of their own, and pattern and mirror features take their faces from the source feature, so those rows say nothing. Undo removes the entry and Redo brings it back with its list.

Tips that make editing earlier features safer:

- Put fillets, chamfers and shells late in the history.
- Dimension and constrain sketches, and give features and sketches clear names.
- Use variables for sizes that several features share. See [Equations and variables](equations.md).
- Use **Suppress** to test whether a feature is the cause.
- Use the rollback line to edit a feature "as it was" without looking at the later features.

## Failures and the Diagnostics tab

Failed features are red in the tree. The drawer's **Diagnostics** tab explains the **cause** first and lists the features that only fail because of it. Fix the cause and the others usually clear. See [Checks and diagnostics](../analysis/checks.md).

## Next

- [Equations and variables](equations.md)
- [Fillets, chamfers, shells and drafts](edges.md)
- [Saving and opening](../files/files.md)
- [Checks and diagnostics](../analysis/checks.md)
