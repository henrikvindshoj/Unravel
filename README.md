# Unravel

Discover how things connect. Unravel is a desktop browser graph explorer for investigators, analysts and people working with linked records.

New to Unravel? [Build the app and follow a payment](docs/EXAMPLES.md) using the offline preview, then try the runnable configuration and connector examples.

## Start exploring

The [home screen](docs/images/start-dark.png) starts without a graph or external requests. Use Tab to move between controls and Enter to choose a starting point. Escape closes a dialog.

- **Load configuration** reviews a local JSON file or a public HTTPS URL before opening an empty graph.
- Choose **Unravel → Save workspace** in the banking preview or **Save** in a configured workspace. Name the file and choose **Download .unravel**. The unencrypted file contains the configuration, full records (including hidden fields), connections, positions, pins, viewport and physics pause state. Keep it private. Session credentials, undo history and pending requests are excluded. Check that the download finished before leaving.
- Choose **Open workspace** from home, the banking **Unravel** menu or **Settings** in a configured workspace. Select a version 1.0 `.unravel` file up to 16 MiB. Check the names, counts and API origins, then choose **Restore workspace** or **Replace workspace**. Opening works offline. Invalid files and cancellation leave the current graph untouched. Replacement discards unsaved edits, clears session credentials and starts with empty undo and redo history. The offline banking connector requires the bundled demo configuration.
- **Open banking preview** loads synthetic data locally and carries over the [selected theme](docs/images/start-light.png).

After a graph or layout edit, switching scenarios or going home asks whether to [discard changes](docs/images/discard-dark.png). Choose **Keep editing** or press Escape to stay. Reloading or closing the tab can also trigger a browser warning. Returning to the original history position clears the warning. Selection, inspection, zoom and panning do not count as edits.

## Embed Unravel

Run the engine without a DOM or mount it with independent search, context menu and details callbacks. The [integration guide](docs/integration/README.md#replaceable-ui-adapters) includes React and plain TypeScript examples. Open **Plain TypeScript example** and choose **Two embedded graphs** to try [independent instances](docs/images/adapters-dark.png). Each graph has its own search, selection, details format and undo history.

## Try the production banking preview

Run `pnpm install --frozen-lockfile`, `pnpm build` and `pnpm --filter @unravel/web preview`, then choose **Open banking preview** or append `?banking` to the app URL. Switch between six scenarios, hover or click cards for full values, and search all 1,940 synthetic records. Click a result name to inspect it or check its box to select it for addition. The preview runs locally without API requests.

Try **Alice Holm** in **Shared device** with **All types** selected. Check U102 and A002, then choose **Add selected (2)**. Undo removes both new cards together. Changing the type filter keeps checked rows. Editing the query or pressing Escape clears the selection. [Dark search](docs/images/search-dark.png) · [Light search](docs/images/search-light.png)

Open `?banking&recovery=search` and search for **Alice Holm** to simulate a customer endpoint failure. Account results remain available. **Retry** repeats only the failed request.

Search for **Payment** to see the first 20 of 1,500 matches. Choose **Load more** to append the next 20 and focus the first new result. The offline connector returns a cursor after each batch, so the next search starts after the last displayed record. Search for **Alice** to try a shorter final batch. Closing search or changing the query starts a fresh batch.

Click a card, connection line or label to open its floating inspector. The [fields view](docs/images/inspector-dark.png) follows the configuration order and shows long values in full. Use the copy icon beside a value, or choose **Raw JSON** to inspect the [complete mapped record](docs/images/inspector-light.png). **Copy JSON** includes fields hidden from the card and any details loaded during this inspection. Check the contents before sharing. If clipboard access is unavailable, select the text to copy it manually. Click outside the panel or press Escape to close it.

Inspect U101 to see the account count fetched on inspection. A001 gets its total payment count when added to the graph. Search for P401 and choose **Load details** to reveal its synthetic reference. Reopening the payment requires a new request. To simulate a failed manual request, use `?banking&recovery=details` and choose **Retry details** after the first attempt. [Manual loading](docs/images/details-dark.png) · [Retry](docs/images/details-light.png)

To try recovery offline, open `?banking&recovery=slow`, search for **Payment** and choose **Load more**. Cancel within five seconds, then choose **Retry**. The first 20 results stay visible and the next page starts at P421. Use `?banking&recovery=500` for a simulated service failure. Each example affects only the first continuation in a scenario. Normal searches have no artificial delay.

The **Unravel** menu is available in both the banking preview and configured workspaces. Use **Ctrl/⌘+O** to open a local workspace, **Ctrl/⌘+S** to save and **Ctrl/⌘+Shift+E** to export PNG. Use the menu if your browser reserves a shortcut. Arrow keys move between available actions and Escape closes the menu.

**Clear canvas** asks for confirmation, then removes all cards and links together. It keeps your configuration and session credentials. Undo restores the graph in one step. If the graph exceeds the undo limit, it stays intact. You can save an empty workspace, reopen it offline and use **Search records** to start exploring. Save a local file before leaving to keep changes across sessions.

The preview opens in dark mode. Choose **Light theme** to switch. In search, use ↑ and ↓ to browse results and Enter to inspect a record. Escape returns to search. Changing the system motion preference preserves your graph and undo history.

Right-click Henrik in **Shared device** and choose **Refresh record**, or choose **Unravel → Refresh graph** for all records on the canvas. In a configured workspace, use **Settings → Refresh graph**. Review the destinations before selecting **Refresh now**. The offline demo retrieves seven records and skips six connections without refresh mappings. Missing and failed records keep their saved values. Cancel while requests are running to discard pending updates. Undo reverses all changes together.

Choose **Unravel → Export PNG** in the banking preview or **Settings → Export PNG** in a configured workspace. Check the [full graph preview](docs/images/png-dark.png), choose 1× or 2× and select **Download PNG**. The image includes offscreen cards, pins and labelled connections in the current theme. Controls, selection outlines and hover effects stay out of the image. Large graphs scale down automatically. Check the pixel dimensions and any sensitive information before sharing.

Each scenario opens with two graph additions. Use the curved arrows at the top right or **Cmd/Ctrl+Z** and **Cmd/Ctrl+Shift+Z** to undo and redo. In **Shared device**, undo once to keep just the two customers and their shared MacBook. Redo restores the accounts, addresses and links offline. Switching scenarios starts a fresh history.

Click a card to select and inspect it. Shift-click toggles individual cards. Shift-drag in either direction to add every card whose bounds touch the rectangle. Click empty space or the selection count to clear the group. Hover over Henrik in **Shared device** to highlight his account, address and MacBook. Peter fades because he is two connections away.

Press **/** with the canvas focused to open search. Right-click a card or press **Shift+F10** with the selection focused on the canvas. The [entity menu](docs/images/context-dark.png) offers inspection, configured actions, pinning and removal. Use ↑ and ↓ to navigate, Home or End to jump, Enter to activate and Escape to return. Right-clicking outside a selection selects that card alone.

Shift-click Henrik and Peter, then right-click either customer. Choose a [shared action](docs/images/context-light.png), then **Run for all (2)** or pick one customer. Right opens the record list and Left returns. Each run adds the successful results in one undo step. **Load more** advances only customers with another page. Mixed types offer standard controls only. Pinning, unpinning or removing the selection takes one undo step.

To try a [partial failure](docs/images/bulk-light.png), open `?banking&recovery=bulk`. In **Shared device**, undo once to leave just the two customers and their MacBook. Select both customers and run **Device and address** for all. Henrik’s address appears first. Choose **Retry failed (1)** to add Peter’s address without repeating Henrik’s request. Both customers keep their links to the [same MacBook](docs/images/bulk-dark.png).

Select cards and choose **Remove**, or press **Delete** or **Backspace** outside the search field. Only the selected cards and their connections leave the canvas. Removing both customers in **Shared device** leaves the MacBook, accounts and addresses visible. One undo restores the whole layout. All records remain searchable.

Choose **Pause physics** in the top toolbar to arrange cards without moving their neighbours. Drag a card, then choose **Unpin**. The card stays where you dropped it until you choose **Resume physics**. Pinned cards stay fixed after resume. You can still pan, zoom, inspect, undo and redo while paused.

Drag a card to pin it. To move a group, Shift-click the two customers in **Shared device**, then release Shift and drag either customer. Both cards keep their spacing and show pin icons. Choose **Unpin** beside the selection count to release the selected pins. One undo restores the entire group’s previous positions and pin states.

Drag empty space or scroll with two fingers to pan. Pinch or turn the mouse wheel to zoom around the pointer. The bottom-right controls zoom out and in, reset the zoom to 100% when you click the percentage, and fit the whole graph between the toolbars.

Cards and links fade in and out. A new link between two cards already on the canvas gets a brief highlight. Undo, redo and layout replay never repeat the highlight. Pausing physics or enabling reduced motion makes graph edits appear immediately.

To try it in **Shared device**, click **Undo** once. Search for **L001**, check the address and choose **Add selected (1)**. Inspect Henrik Larsen (U101) and choose **Device and address**. The new **Lives at** link lights up while the existing **Uses** link stays unchanged. [Dark theme](docs/images/discovery-dark.png) · [Light theme](docs/images/discovery-light.png)

Each scenario settles using D3 force simulation. Choose **Replay layout** to watch the cards spread into place again. With reduced motion enabled, the preview goes straight to the settled graph. The simulation stops when idle. The layout uses the measured width and height of each card to keep movable cards apart.

Before creating the graph, the preview validates its [banking configuration](apps/web/src/demo/preview.json) against [schema 1.0](docs/configuration/README.md). It then checks API and connector names, mapped types, link endpoints and template variables. The preview lists invalid fields and available names before opening a graph. The same file defines cards and relationships. Solid arrows show ownership and payment direction. Dashed lines link people to devices and addresses. Click a line or its label to inspect both endpoints. Select Henrik Larsen (U101) in **Shared device** and choose **Outgoing payments** under **Explore connections**. Inspect P401, then choose **Receiving customer** to add U102. Return to U101 and choose **Load more · Outgoing payments** to add the remaining seven payments. The preview uses ten rows per page for this action. Each page is a single undo step when it changes the graph. Use **Reload** in the entity menu to repeat a completed action. The number beside an action counts matching results, including records already on the canvas. Add a search result to the graph before expanding it.

The preview uses a bundled mock connector for search, details and expansion. No network connection is needed after the app loads. [Dark inspector](docs/images/mock-dark.png) · [Light account expansion](docs/images/mock-light.png)

Search for **A001** to see a single owner and the account’s payment counts. Compare **A180** in **Joint account**. Both payment counts are zero because the example payments go to accounts owned by the two companies separately. Counts include all payments in the synthetic dataset, even when their cards are off the canvas. See [A001 in dark mode](docs/images/fields-dark.png) and [A180 in light mode](docs/images/fields-light.png).

In **Common recipient**, click the **Paid to** link beside P405 to inspect its payment ID, amount and date. The [payment card example](docs/images/mapping-light.png) and [direct transfer example](docs/images/mapping-dark.png) use the same JSON mapping engine. The demo supplies synthetic results locally.

In **Parallel transfers**, click each curve to inspect its payment ID, amount, accounts and date. The dashed loop summarises the route from Alice through Liva and back (P420 and P672). It counts as a connection and adds no payment to the dataset.

In **Customer hub**, Henrik stays in the centre while two accounts, a device, an address and four outgoing payments settle around him. Click any payment to inspect its details.

![Nine cards in the settled Customer hub](docs/images/hub-dark.png)

## Load a configuration

Choose **Load configuration** on the home screen or in the **Unravel** menu of the banking preview. Select [banking.json](configurations/banking.json) or [github.json](configurations/github.json) from a local checkout, or enter a public HTTPS link to a JSON file and select **Review URL**.

Review the names and version. **Start empty workspace** starts a new empty graph. **Replace workspace** clears the current graph and history after confirmation. Cancel or press Escape to keep the current workspace. Invalid documents and failed downloads leave it intact.

To try API access, open [banking-access.json](configurations/banking-access.json) in a fresh workspace. Use fictitious values only. Choose **Set token** or **Set key**, check the API and destination, then choose **Use for session**. No request is sent. **Forget** clears one value. Replacing the workspace or reloading clears both.

The configuration stays in memory until you reload or leave the page. Loading the banking configuration starts empty. Choose **Open banking preview** on the home screen for the six offline scenarios. In a configured workspace, review the API destinations and enter any required credentials. Type a query and press Enter or **Search** to send it to the selected endpoints. The example banking API uses a placeholder host. **Settings** reopens the configuration and access controls after adding results.

## Archived prototype

Download [the standalone prototype](prototypes/unravel-v1.html) and open it locally in a desktop browser. Choose **Explore banking demo**, then right-click Henrik Larsen and Peter Madsen in turn and select **Devices**. Inspect the shared MacBook. Shift-click both customers to try a group action.

The prototype uses fictional local data and an earlier file format. Use sample data only. Use the current app for configurable REST connections.

## Static distribution

[Simply.com deployment](docs/SIMPLY.md) promotes the tested build from TEST to production after approval.

[Download and serve the tested build](docs/DISTRIBUTION.md) at a domain root or project subdirectory. Successful main builds include a static ZIP. Publishing to GitHub Pages requires a separate deployment review.

## Follow development

- [v0.1.0 acceptance evidence and limitations](docs/RELEASE-0.1.0.md)
- [Requirements and user journeys](docs/PRODUCT_SPECIFICATION.md)
- [Design system](docs/DESIGN_SYSTEM.md) and [technical design](docs/ARCHITECTURE.md)
- [Configuration guide](docs/configuration/README.md) and [engine integration guide](docs/integration/README.md)
- [Roadmap](docs/ROADMAP.md), [task specifications](docs/BACKLOG.md) and [milestones](https://github.com/henrikvindshoj/Unravel/milestones)
- [Desktop accessibility and browser review](docs/ACCESSIBILITY.md)
- [Interactive performance and timing budgets](docs/PERFORMANCE.md)
- [End-to-end investigation journeys and browser reports](docs/TESTING.md#end-to-end-investigation-journeys)
- [Contributing](CONTRIBUTING.md) and [privacy](SECURITY.md)

Released under the [MIT license](LICENSE). Both build outputs include project, icon and dependency notices. See the [production privacy and license review](docs/PRIVACY_REVIEW.md).

## Explore time

In the banking preview, choose **Payment cycle**, then the clock button **Explore time**. The latest event opens as a flat overview. Drag the timeline backwards or choose **Explore history** to separate the payments into time layers. Blue rails track undated customers. The highlighted plane follows the time cursor. Use **Return to latest** or End to collapse the graph again. Reduced motion skips the transition.

- Drag empty space to orbit in history, Shift-drag to pan and scroll to zoom. Drag a node to adjust its position in this view. Select one to inspect connections and jump to their dates.
- Use the arrow keys to step between events. Play in either direction, change speed or choose **Through cursor** to hide later events. Adaptive spacing compresses long intervals using their square root. Equal spacing gives every interval the same width.
- The view uses only loaded entities and connections, with at least two distinct dates. Configured card or detail properties containing ISO calendar dates or timestamps with a UTC offset are eligible. Automatic dates use the first matching property per record. Choose a field to narrow this down. Undated links inherit a connected event's time when available. Times are shown in UTC.
- The time view requires WebGL 2. Close it to resume editing. Temporary positions, camera and playback changes stay in this view. Opening it makes no data requests and leaves workspace history unchanged.

[Latest view in light mode](docs/images/time-latest-light.png) · [History in dark mode](docs/images/time-history-dark.png)
