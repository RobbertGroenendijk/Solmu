# Concept graph

Image and text nodes between a start and a done node, and wires that show how they relate. Open it with the menu at the top left. Every project has one, next to its task graph.

Sharing concept graphs with a team is not there yet.

![An image node with a list of three items, wired to another image node and to text nodes, between a start and a done node](images/concepts.png)

## The example

![The example: ideas for a valley in a game, with every kind of node](images/concept-example.png)

The concept graph of your first project starts with an example: ideas for a valley in a game. It shows everything that the concept graph can do, and every node says what it is for.

**Add the example** in the `...` menu puts it in any project, below what you have there. When it is there already, **Reset the example** makes it new again. What you changed in the example is replaced then, but your own nodes stay as they are, and you can undo it. To remove the example, select its nodes and delete them.

One of its task requests is fulfilled by a task of the example in the task graph. In a project without that task it is open.

## Adding nodes

Press **Add node**, double-click an empty spot, or press `Tab` with the mouse over the canvas. Then choose what you want:

- **Image node**: a picture with a title, a description and a list of items that you can draw on the picture for.
- **Collage node**: a board with image nodes inside, that shows all of their pictures together. See [Collage nodes](#collage-nodes).
- **Collage combine and collage split nodes**: put images together and take them apart. See [Combining and splitting collages](#combining-and-splitting-collages).
- **Text node**: a title and text.
- **Palette, link and video nodes**: colours, websites and clips. See [Palettes, links and videos](#palettes-links-and-videos).
- **Approval node**: waits until the right people approved what comes before it. See [Approval](#approval).
- **Task request node**: asks for a task in the task graph. See [Task requests](#task-requests).
- **Merge, combine and split nodes**: see [Merging, combining and splitting](#merging-combining-and-splitting).
- **Group box and comment box**: see [Boxes](#boxes).

You can also drop pictures and videos on the canvas, or paste a picture, text or the address of a website. Several pictures at once become a node each. A picture can't be dragged in from another website. Copy it there and paste it here, or save it first.

Pictures larger than 2560 pixels are made smaller, to keep the canvas quick. Animated GIFs stay as they are.

Drag a node by any part of it. It snaps to the grid, as in the task graph. Hold `Alt` to move it freely, or press `G` to turn snapping off. Drag the round handle to change its size.

## Image nodes

Click a node to give it a title and description in Parameters. They are shown at the top of the node.

The list at the right of the picture has numbered items. Each has a title, a description, a colour, a status and a pin for wires. Press **Add item** and type its title in Parameters. It can stay only text.

**Draw on the picture for an item** with the pen in its row, with **Draw on the picture** in Parameters, or with `C` when it is selected. You can add as many strokes as you like, all with the number and colour of the item. Press **Done** or `Escape` to stop.

There are six ways to draw:

- **Freehand** goes around something, and closes by itself when you let go.
- **Ellipse** and **rectangle** go from one corner to the other. Hold `Shift` for a circle or square.
- **Line** stays open, for example to follow an edge.
- **Arrow** goes from where you press to what it points at.
- **Text** puts words on the picture. Press a spot, type, and press `Enter`. `Shift+Enter` goes to the next line. Click the words later to change them or their size.

Every new item gets a colour that the picture doesn't have yet. You can change it in Parameters, with the line width and fill of all its strokes.

**Click an item in the list** to light up its strokes. The nodes it is wired to stay as they are, and everything else fades. If one of them is out of view, the canvas moves to show them all. Click it again, or an empty spot, to see everything.

**Click a stroke on the picture** to change only that one: drag it or its handle, choose another shape or line width, or press `Delete`. Its item stays, also when it was the last one. Deleting an item takes its strokes with it.

### Versions

![A picture with three versions, comments, an arrow and words, next to a palette, and a video and link in a group box](images/concept-extras.png)

**Add a version** in Parameters keeps a new take on a picture in the same node, with the same list, wires, strokes and comments. Press the number on the picture, such as **2 of 3**, to see the next one, or choose one in Parameters. There you can also give versions a name and remove them.

**Compare** shows two versions side by side, or over each other with a slider. To compare two image nodes, select both (`Shift` and click) and press **Compare** in Parameters.

## Comments

Every node and every item in a list has **Comments** at the bottom of Parameters. An icon shows how many there are.

**To comment on a spot of a picture**, press `M`, or **Comment on a spot** in the Parameters of an image. Then press the spot, and type. This works on the pictures of a collage too. You can drag the comment somewhere else. Tick **Resolved** when it is dealt with: it stays there in grey. A comment in which you type nothing goes away by itself.

With nothing selected, Parameters lists the latest comments that are not resolved. Searching for `has:comments` finds everything that something was said about.

Comments have your name and the time. They are only in your own browser, like the rest of the concept graph, so others don't see them yet.

## Collage nodes

![A collage of five pictures, with the options for its arrangement](images/collage.png)

A collage node is a board of its own, just like a task with sub-tasks in the task graph. Inside are normal image nodes. The node shows all of their pictures together, arranged for you, with what is marked on them.

Add one with **Add node**, and choose as many pictures as you like. To add more, press **Add pictures**, or drop or paste them on the node.

### Inside a collage

![The board of a collage, with five image nodes](images/collage-board.png)

Double-click the pictures, or press the arrow in the title, to open the board. The path at the top takes you back, and so does `U`.

It works like the main board. You can move, wire and change the image nodes, and add text, task requests and every other node. All images on the board show on the collage, and so do those of a collage inside it. The other nodes only show when you open the board.

Everything inside waits for what comes before the collage. The collage follows what is inside: it is done when all of that is done.

### Working from the outside

You don't have to open the board for most things. Every image has a number, which it keeps when you arrange the collage in another way.

- **Press the number on a picture** to add an item for that image. Item 2.1 is the first one of image 2. While you draw for it, the other images fade and you can only draw on that one.
- **The list** has every image with its items. Click one to change it in Parameters, and click its status to change that.
- **Every image and item has a pin**. What you wire to it only waits for that image or item.
- **Add item** is for something about the whole collage. That is only text, because strokes belong to one image.

It doesn't matter where you change something: the node and the board show the same images.

### Arranging the pictures

If you know PureRef, you will recognise the options in Parameters. Pictures are never cropped.

**Arrangement** says how the pictures are placed:

| Arrangement | What it does | In PureRef |
| --- | --- | --- |
| Optimal | Packs the pictures as close together as they go | Arrange > Optimal |
| Horizontal | Puts all in one row | Distribute > Horizontal |
| Vertical | Puts all below each other | Distribute > Vertical |
| Stack | Puts them on top of each other | Stack |
| Rows | Fills every row, with pictures of the same height | |
| Columns | Makes all pictures equally wide, each in the shortest column | |
| Grid | Gives every picture the same space | |
| Large first | Makes the first picture large, with the next ones beside it | |

**Make equal** says how large pictures are next to each other, like *Normalize* in PureRef: the same height, width, longest side or area. **As they are** keeps the size that the files have. This is for the first four arrangements. The others decide it themselves.

**Order** sorts the pictures by when you added them, by the name of the file, or randomly. Choose the same one again to turn the order around. For Optimal the order makes no difference.

You can also choose:

- the shape of an optimal collage: wide, square or tall;
- how many go next to each other, for rows, columns and grids;
- where pictures align that are not equally high or wide;
- the space between them, and the width of the collage.

In a **stack**, the first picture is on top. **Next picture** on the node puts it at the back. Click an item in the list to bring up the picture it is drawn on.

Under **Pictures** you change the order, and delete image nodes.

### Combining and splitting collages

![A collage that is split into four images, and two of those combined with another image](images/collage-nodes.png)

**A collage combine node** turns everything you wire in into one collage: image nodes, whole collages, or single images from the list of a collage. It has the same arrangements. Remove a wire to take an image out.

**A collage split node** shows every image of a collage by itself, as large as you like, each with a list and a pin.

Both show images that are somewhere else, so what you mark there is kept with the image, and shows everywhere that image is. Deleting one of these nodes leaves the images alone.

### Collages from before

Collages that you made before they had a board are converted when you open them. Every picture becomes an image node, with its items and strokes. An item that was drawn on several pictures becomes one item for each of them.

## Text nodes

A new text node is ready to type in. Click somewhere else when you are done, and double-click the text to change it. Parameters has the status, the title, the font size and a colour for the whole node, like a sticky note.

## Palettes, links and videos

They have a status, a department, comments and pins, just like text nodes.

**A palette node** holds up to 24 colours. Press one to copy it. In Parameters you can change, name and add them, and:

- **Pick from a picture** takes the colour of each spot that you press, on any picture, until you press **Done**;
- **Main colours of what is wired in** takes them from the images and collages that are wired into the palette.

**Make a palette** in the Parameters of an image makes a palette with its main colours, wired to it.

**A link node** opens a website in a new tab. Pasting an address on the canvas makes one too. A video on YouTube or Vimeo can also play on the node with **Play here**. Only then does your browser connect to that website.

**A video node** plays a file of up to 50 MB. MP4 works in every browser. Put a longer video online and use a link node.

It has a list, like an image node, but its items are linked to moments in the video instead of strokes:

- **Add item** adds one for the moment that the video is at, and pauses it.
- Press an item, its time, or its number on the strip below the video to go to that moment. While the video plays, the item that it is at lights up.
- Parameters of an item has the moment, which you can type, such as `1:05`, or set to where the video is now. Without one the item is only text. The clock in its row links it to a moment.

Items are numbered in the order of their moments. Each has a status, comments and a pin, as in any list, and the video follows the status of its items.

## Boxes

Boxes are the same as in the [task graph](user-guide.md#group-boxes-and-comment-boxes). They only organise the board, and have no wires or status.

- **A group box** (`Shift+O`) goes around the nodes that you selected, and moves them along. Drag nodes into it or out of it.
- **A comment box** (`Shift+P`) is text on the board itself.

## Finding your way

**Search** at the top right, or `/`, finds nodes and list items by what is written on them, also inside collages. What doesn't match fades. You can search by status, department and more, such as `status:review` or `dept:concept`. The **i** in the search bar explains it all.

**The map** in the corner shows the whole board when part of it is out of view. Press or drag in it to go there. You can turn it off in Settings. A phone doesn't show it.

**Layout**, or `L`, puts all nodes of the open board in order: what is wired goes in columns from left to right, and the rest in rows below that. Group boxes keep their nodes together. It does this once, so you can move things again afterwards, or undo it. The space between nodes is a setting.

## Templates

**Templates** in the `...` menu has boards to start from: a character, an environment, a moodboard and a storyboard. They come below what is there already. Drop your own pictures in their collages.

To keep your own, select nodes or a group box and press **Save as template** in Parameters. All projects share those. They keep pictures and texts, but not statuses, approvals and comments. Rename or delete them in the same window.

## Wires

**Every node has two pins**: one at the left and one at the right. **Every item in a list has a pin of its own**, behind its row in the list.

Pull a wire from any pin:

- onto a pin, to connect it there. It stays on that side;
- onto the middle of a node, to connect it at the side that fits best, also after you move things;
- onto an empty spot, to add a node there that is connected right away.

You can also click a pin and then click where the wire should go. A pin can have as many wires as you like.

**The arrow on a wire points at what comes after.** That is the node you pull the wire to. There are exceptions: a wire from the left of a node leads to what comes *before* it. Start, list items, and what a merge or split node lists always come first. Wires always go into a combine node's list. Click a wire and press **Turn around** if it should be the other way. Wires can't go around in a circle.

Wires from an item have the colour of that item. The others are grey, green when they come from something done, and purple when it was cut. Click a wire to give it a colour or width of its own, and press `Delete` to remove it. When you delete a node or an item, its wires go too.

## Statuses

Nodes, and the items in the list of an image node, have the same [statuses](user-guide.md#statuses) as tasks: to do, awaiting, in progress, in review, blocked, done and cut. Click the coloured square on a node or in the list to change it, or use Parameters.

They follow the wires in the same way:

- **Awaiting** comes by itself, when everything before a node is done. Until then the node says what it needs.
- **Cutting** a node blocks everything after it that is not done.

**An image node with a list follows its items**, like a task follows its sub-tasks. It is done when all of its items are, and in progress once one has started. You can still cut the node as a whole. The first item you add takes over the status that the node had.

What you wire to an item only waits for that item.

The bar at the bottom shows how many concepts have each status. An image node with a list is counted as its items. On a phone, tap it to see the numbers.

## Departments

Image and text nodes, and items in a list, can have a department, from the same list as tasks. Click **Set department** on a node, or choose one in Parameters. An item has the department of its image, unless you choose another one. It then shows as a small square in its row, and as a label on the node.

## Approval

This works as it does for [tasks](user-guide.md#approval-node):

- **Include in approval process**, in Parameters of a node or item, gives it an orange dot until it is approved.
- **An approval node** lists everything before it that has this ticked. The people you choose there tick each one, and what comes after the node waits for that.
- **Without an approval node** you tick **Approved** in Parameters.

The dot is green once it is approved. You can approve something when it is in review or done. If it is opened again, it has to be approved again.

## Task requests

![A task request node after an item in an image node, for 3D art and Code](images/task-request.png)

A task request node asks for a task in the [task graph](user-guide.md#task-requests) of the same project. Wire it to the concept it comes from, so that whoever makes the task knows what it is about.

It has a title, a description and the **departments to notify**. You can also fill in:

- **Priority** and **needed by**, which become the priority and due date of the task;
- **Done when**: what has to be delivered;
- **Asked by**: who to go to with questions. It starts with your own name, if Solmu knows it.

**A request is open until a task is chosen for it.** Do that in the dropdown menu on the node or in Parameters. Tasks with a similar name come first, and you can type to find another one. In the task graph someone can also make the task from the request. The request is then fulfilled: it turns green, and what comes after it can start. The node shows the status of the task, and **Open in task graph** takes you there.

When the task is deleted, the request says so and is open again.

**The departments see open requests in the task graph.** To tell them yourself, press **Write a message**. That gives a text to copy into your chat, and links to the Slack profiles of people who are listed in those departments. Solmu doesn't send anything by itself.

## Start and done

Every graph runs from a **start** node to a **done** node. Everything you add goes in between, and a faint line shows what has no wire on that side yet. The done node shows how all concepts together stand, just like on a task board.

They move aside by themselves when you add or move nodes. Drag one, and it stays where you put it. They can't be deleted.

## Merging, combining and splitting

These work as in the [task graph](user-guide.md#merge-node):

- **A split node** takes one wire from an image node, and gives every item in its list a pin of its own. What you wire to a pin only waits for that item. New items show up by themselves. An item in a list has a pin already, so use this when you want those pins somewhere else on the canvas.
- **A combine node** turns many wires into one. Everything you wire in gets a pin of its own, and there is always a free one. What comes after it waits for all of them. When a node already has several wires coming in, select it and press **Combine into one wire** in Parameters.
- **A merge node** follows other concepts without a wire, for example from the other side of a large canvas. Pick nodes and list items by name when you add it, and change them in Parameters. It is done when all of them are, and each has a pin of its own.

When you delete a combine or split node, what was on either side is connected directly. A merge node stops following what you delete.

## Parameters

The panel at the right shows what you clicked and everything you can change about it, as in the task graph. For nodes and items it also lists what they come after and what they lead to, with the status of each. Click a name to go there.

Press `P` or the button at the top right to open or close it.

## Drawings from before

The first version had a pen, an eraser and texts that you could write on a picture. What you made with those is still there. You can click it to change its colour or delete it, but you can't add more.

## Shortcuts

| Action | Keys |
| --- | --- |
| Add a node | `Tab`, or double-click |
| Draw on the picture for the item you selected | `C` |
| Comment on a spot of a picture | `M` |
| Stop drawing, select nothing | `Escape` |
| Search | `/` |
| Put all nodes in order | `L` |
| Group box / comment box | `Shift+O` / `Shift+P` |
| Move the canvas | Drag an empty spot, or hold the space bar |
| Zoom | Scroll, or pinch |
| Parameters | `P` |
| Snap to grid | `G` |
| Open the board of a collage, and back up | `I`, or double-click its pictures, and `U` |
| Show everything / what is selected | `H` / `F` |
| Select more | `Shift` and click, or `Ctrl+A` |
| Duplicate, delete | `Ctrl+D`, `Delete` |
| To the front or back | `]` and `[` |
| Nudge | Arrow keys, further with `Shift` |
| Undo / redo | `Ctrl+Z` / `Ctrl+Shift+Z` |

## Where it is kept

Everything is in your own browser. Clearing the browser's data for the site removes it. **Back up everything** and **Export this project** in the `...` menu include the graph with its pictures and videos, and a backup also has your own templates. A file holds up to 200 MB of videos. Solmu tells you when some are left out. **Save as one picture** makes a PNG of the whole graph.

When a team shares its projects, concept graphs still stay in your browser, and your team doesn't see them.
