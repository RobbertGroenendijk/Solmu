# Concept graph

Image and text nodes between a start and a done node, and wires that show how they relate. Open it with the menu at the top left. Every project has one, next to its task graph.

This is a first version. Video, sharing with a team, and links to tasks are not there yet.

![An image node with two marked parts, wired to another image node and to text nodes, between a start and a done node](images/concepts.png)

## Adding nodes

Press **Add node**, double-click an empty spot, or press `Tab` with the mouse over the canvas. Then choose what you want:

- **Image node**: a picture with a title, a description and a list of the parts that you mark on it.
- **Text node**: a title and text.

You can also drop pictures on the canvas, or paste a picture or text. Several pictures at once become a node each. A picture can't be dragged in from another website. Copy it there and paste it here, or save it first.

Pictures larger than 2560 pixels are made smaller, to keep the canvas quick. Animated GIFs stay as they are.

Drag a node by any part of it. It snaps to the grid, as in the task graph. Hold `Alt` to move it freely, or press `G` to turn snapping off. Drag the round handle to change its size.

## Image nodes

Click a node to give it a title and description in Parameters. They are shown at the top of the node.

**Mark a part** to say something about one piece of the picture:

1. Press **Mark a part** at the right of the picture, or press `C`.
2. Choose **freehand**, **ellipse** or **rectangle**, and a line width. Every new part gets a colour that the picture doesn't have yet. Pick one yourself if you want another.
3. Draw around something. A freehand line closes by itself when you let go. For a shape, drag from one corner to the other. Hold `Shift` for a circle or square.

The part gets the next number, on the picture and in the list at the right. Give it a title and description in Parameters.

**Click a part in the list** to light it up on the picture. The nodes it is wired to stay as they are, and everything else fades. If one of them is out of view, the canvas moves to show them all. Click it again, or an empty spot, to see everything.

Click the part again later to change its shape, colour, line width and fill, or drag it and its handle to put it somewhere else. Freehand can become an ellipse or rectangle, but not the other way around.

## Text nodes

A new text node is ready to type in. Click somewhere else when you are done, and double-click the text to change it. Parameters has the status, the title, the font size and a colour for the whole node, like a sticky note.

## Wires

**Every node has four pins**: top, right, bottom and left. **Every marked part has a pin of its own**, behind its row in the list.

Pull a wire from any pin:

- onto a pin, to connect it there. It stays on that side;
- onto the middle of a node, to connect it at the side that fits best, also after you move things;
- onto an empty spot, to add a node there that is connected right away.

You can also click a pin and then click where the wire should go. A pin can have as many wires as you like.

**The arrow on a wire points at what comes after.** That is the node you pull the wire to. There are three exceptions: a wire from the left or top of a node leads to what comes *before* it, a marked part always comes first, and so does the start node. Click a wire and press **Turn around** if it should be the other way. Wires can't go around in a circle.

Wires from a part have the colour of that part. The others are grey, green when they come from something done, and purple when it was cut. Click a wire to give it a colour or width of its own, and press `Delete` to remove it. When you delete a node or a part, its wires go too.

## Statuses

Nodes, and the marked parts in the list of an image node, have the same [statuses](user-guide.md#statuses) as tasks: to do, awaiting, in progress, in review, blocked, done and cut. Click the coloured square on a node or in the list to change it, or use Parameters.

They follow the wires in the same way:

- **Awaiting** comes by itself, when everything before a node is done. Until then the node says what it needs.
- **Cutting** a node blocks everything after it that is not done.

**An image node with marked parts follows them**, like a task follows its sub-tasks. It is done when all of its parts are, and in progress once one has started. You can still cut the node as a whole. The first part you mark takes over the status that the node had.

What you wire to a part only waits for that part.

The bar at the bottom shows how many concepts have each status. An image node with parts is counted as those parts. On a phone, tap it to see the numbers.

## Start and done

Every graph runs from a **start** node to a **done** node. Everything you add goes in between, and a faint line shows what has no wire on that side yet. The done node shows how all concepts together stand, just like on a task board.

They move aside by themselves when you add or move nodes. Drag one, and it stays where you put it. They can't be deleted.

## Parameters

The panel at the right shows what you clicked and everything you can change about it, as in the task graph. For nodes and parts it also lists what they come after and what they lead to, with the status of each. Click a name to go there.

Press `P` or the button at the top right to open or close it.

## Drawings from before

The first version had a pen, an eraser and texts that you could write on a picture. What you made with those is still there. You can click it to change its colour or delete it, but you can't add more.

## Shortcuts

| Action | Keys |
| --- | --- |
| Add a node | `Tab`, or double-click |
| Mark a part of a picture | `C` |
| Stop marking, select nothing | `Escape` |
| Move the canvas | Drag an empty spot, or hold the space bar |
| Zoom | Scroll, or pinch |
| Parameters | `P` |
| Snap to grid | `G` |
| Show everything / what is selected | `H` / `F` |
| Select more | `Shift` and click, or `Ctrl+A` |
| Duplicate, delete | `Ctrl+D`, `Delete` |
| To the front or back | `]` and `[` |
| Nudge | Arrow keys, further with `Shift` |
| Undo / redo | `Ctrl+Z` / `Ctrl+Shift+Z` |

## Where it is kept

Everything is in your own browser. Clearing the browser's data for the site removes it. **Back up everything** and **Export this project** in the `...` menu include the graph and its pictures. **Save as one picture** makes a PNG of the whole graph.

When a team shares its projects, concept graphs still stay in your browser, and your team doesn't see them.
