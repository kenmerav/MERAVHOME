# Send to MERAV Studio · 0.4.9

Save a product to the right project, room, item, and design board from its vendor page.

## Everyday use

1. Open the exact product and variant on the vendor's website.
2. Click the **Send to MERAV Studio** extension. It reads the page and shows a product preview.
3. Choose **Project → Room → Item**, such as **Kitchen → Sink**.
4. Click **Save to Kitchen · Sink**.

The extension remembers the project and room. Opening the popup never automatically saves a
product. After a successful save, the destination stays visible and a
second save is disabled. Use **Save this product elsewhere** to deliberately place the product
in another destination.

The preview shows the captured image, name, and available variant information. Open **Product
details** to correct the product, finish, dimensions, quantity, pricing, or installation notes.
Incomplete or unverified information stays flagged for review. For tile, review the intended
surface, manufacturer suitability, coverage, waste, pattern, direction, edges, and grout before
ordering. Capturing a page does not verify its contents.

If the selected item already has a product, the popup names it and the Save button says
**Replace**. To keep both products, use **+ Add room item** and give the additional item a name.

### Where the product goes

- **Room Design projects:** one save updates the room's selection and its linked design-board
  item together.
- **Existing projects:** one save adds or updates the selected item on that room's project
  design board. This does not convert the project to the newer Room Design workflow.
- A room board page is created if needed. Other rooms, manually placed objects, and presentation
  settings are preserved. A replacement keeps the existing linked item's position and size.
- Materials and the Spec Book still use Studio's existing **Send Page to Materials** workflow.
  Importing through the extension does not approve products or order anything.

Existing-project room/item targeting requires the matching Studio API update. With an older
Studio server, the extension retains the available Room Design and direct-board workflows.
Check the destination confirmation after saving.

### Optional tools

Use **More options** for **Design Board Direct**, settings, and product-pricing tools. Direct
board mode lets you choose a specific board page. Right-clicking a product image or page still
opens the room review when the last destination is a room selection; in direct-board mode it
sends to the selected board page.

## Update an existing installation

Updating the Studio website does not update an unpacked extension in Chrome.

1. Close the extension popup and unzip the new package.
2. Copy the new contents into the **same extension folder Chrome already loads**, replacing the
   existing files. Keep that folder in its permanent location.
3. Open `chrome://extensions`, find **Send to MERAV Studio**, and click **Reload**.
4. Confirm the extension card shows **0.4.9**. Refresh an open vendor page before using it.
5. Reconnect to Studio only if the popup asks you to. Existing connection settings are kept when
   reloading the same installed extension.

Do not remove the existing extension or load a second copy just to update it.

## First-time installation

1. Unzip the package to a permanent location.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `send-to-merav-studio` folder containing `manifest.json`.
4. Pin **Send to MERAV Studio** in Chrome's extensions menu.
5. Sign into `https://studio.meravinteriors.com` in the same Chrome profile.
6. Open the extension and click **Connect to Studio**.

Active Studio administrators and employees can connect using their existing Studio login.
Employees do not need to copy a token or an API key.

## Development and release

Studio requires its existing `MERAV_EXTENSION_TOKEN` server configuration. Room Design saves
require the `20261111203248_sync_extension_room_and_board` migration. This version adds no
permissions and requires no new database schema or project conversion.

Run `npm run package:extension` from the repository root to create the versioned ZIP and SHA-256
checksum in `output/extensions/`. The archive contains only the extension runtime, icons, and
this guide. It contains no Studio environment files or credentials.

Studio stores the original product image separately and attempts background removal. If
background removal cannot complete, the original image remains available. Product
extraction uses structured product data, page metadata, HTML, and visible text where available.
