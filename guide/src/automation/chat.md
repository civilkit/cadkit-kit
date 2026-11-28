# Chat: ask for a change in words

The **Chat** panel lets you type a change ("40x40 plate with four countersunk M5 holes, R8 corners") and an assistant edits the part you have open. It uses the **Claude Code you already have on your computer**, under your own login and plan. There is no key to paste, no account with us, and no server of ours in between.

## Before you start

- **Claude Code**, installed and signed in (run `claude` once in a terminal and sign in).
- **The local service** from the CivilKit CAD source (see [Agents and the MCP server](mcp.md) for Node 22 and the kernel file). The service starts Claude Code for the chat and connects it to the part you have open. In the Mac app and on the web the service is the same one; the Mac app does not start it for you yet.

## Open it

1. Press the chat button in the top bar (or open the **Chat** tab of the left panel).
2. Without the service the panel shows the setup card. In a terminal run the command it shows, for example

   ```sh
   node <checkout>/packages/mcp/bin/ck-mcp.mjs --pair
   ```

   (on the hosted app it adds `--allow-origin` with the app's address). It prints a code like `52311-ABCD-EFGH-JKMN-PQRS`.
3. Paste the code in the panel and press **Link**. The link is the same **agent link** as in Settings; it is off again whenever the page closes.

## Use it

- The assistant can also **read numbers off the part** without changing it: how far apart two bodies or faces are, whether a lid clears its box by the gap you need, whether two bodies overlap and by how much, the thinnest wall and where it is, the draft angle of each face against a pull direction, and the manufacturing checks for injection moulding, CNC or printing. Ask, for example, "is there at least 0.2 mm between the lid and the box?" or "does every wall have 1 degree of draft?". These readings need no permission: they work with **Allow it to change this document** off.
- Type a message and press **Send** (or Ctrl/Cmd+Enter). The reply streams in, and each thing the assistant does (looking at the part, taking a picture, running a script) appears as a line.
- **Stop** ends the turn at once. A script that is already running finishes, because a change is applied whole or not at all.
- **Model**: Sonnet (balanced, the default), Opus (most capable) or Haiku (fastest).
- **Tell it about**: **Selection** sends the names of what you have selected, **View** asks it to look at a picture of the part first, **Comments** sends the script saved with the part with its `//` comments. All three are off until you tick them.
- **Allow it to change this document** is the same box as in Settings, Agent link, and it is off every time the link starts. Without it the assistant can look, measure and take pictures but not change anything. With it, each script, undo and redo it runs is **one undo step** and shows a notice, and Undo takes it back like any other step.
- **New chat** forgets the conversation; otherwise a follow-up message continues the same one.

With **Allow it to change this document** ticked, the assistant can do two kinds of change. A script **adds** features after the existing ones. It can also **edit existing features**: change a value (a depth, a radius, a hole size), replace a feature, or remove one, including features you made by hand. It reads the part first and works against the revision it saw, and it can ask what you have selected ("change this one"). Several steps can go in one batch. Each edit or batch is **one undo step** and a failed one changes nothing. The **What changed this turn** card below lists what it changed.

Limits: it can edit only the open document, only with the box ticked, and it can be wrong about what you meant, so check the card and use **Undo this turn** when it did something you did not want. The tool lines read "Changed the part", "Looked at the selection" and "Ran several steps".

If the assistant tries a tool that is not on its list of permitted tools, the line says "This assistant is not allowed to use `tool-name` here" (with the real name of the tool) instead of "it did not work". That is a refusal, not a failure of the tool, and nothing is changed by it. If it calls a tool that does not exist at all, the line says "Tried a tool that is not available (`tool-name`); it carried on" instead of "it did not work"; the assistant is told which tools there are, so this should be rare.

## What changed this turn

When a turn changes the part, a card **What changed this turn** appears under the reply. It lists the features the turn **Added** by name and type. If a turn changed or removed existing features, the card also lists them under **Changed** (with the old and new values of up to three fields) and **Removed**. A turn that changes nothing shows no card.

Press **Undo this turn** to take back everything the assistant did in that turn in one go. The card then says **Undone.** If you changed the part after the turn (any new step, or an undo of your own), or you switched to another document, the button refuses with a note, "The part has changed since that turn, so it was not undone", and nothing is touched: use the normal Undo one step at a time instead. The card belongs to the open chat and is gone after **New chat**.

## What is sent

To Claude, through your Claude Code: your message, the boxes you ticked, and what the assistant's tools return: the part's features and variables, the numbers of a measurement (distances, volumes, face names), a picture of it when it takes one, and the scripts it writes. Claude Code keeps its own session files on your computer as it always does. Nothing is stored in your document and nothing goes to us.

## When something goes wrong

The panel says it in words and never loses your message: the service is not running or the link was lost (start it and paste a new code), Claude Code is not found or not signed in, you hit a usage limit, Claude is busy, another chat is already running, or the assistant reached its limit of 24 steps for one message (what it did so far is in the part; undo it or ask it to carry on).
