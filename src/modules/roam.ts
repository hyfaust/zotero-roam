type ReaderPdfWindow = Window & {
  PDFViewerApplication?: {
    pdfViewer?: {
      pagesCount?: number;
    };
  };
};

const toolbarButtonId = "roam-random-file-button";
const collectionDiceButtonId = "roam-collection-dice-button";
const readerButtonId = "roam-random-page-button";

function getRoamIcon() {
  return `chrome://${addon.data.config.addonRef}/content/icons/roam-random.svg`;
}

function getDiceIcon() {
  return `chrome://${addon.data.config.addonRef}/content/icons/roam-dice.svg`;
}

export class RoamFactory {
  private static readerToolbarObservers =
    new WeakSet<_ZoteroTypes.ReaderInstance>();
  private static mainToolbarObservers = new WeakSet<XULElement>();
  private static toolsMenuObservers = new WeakSet<XUL.MenuPopup>();
  private static pendingMainToolbarWindows = new WeakSet<Window>();
  private static pendingToolsMenuWindows = new WeakSet<Window>();

  static async registerExistingReaderToolbarButtons() {
    await Promise.all(
      Zotero.Reader._readers.map((reader) =>
        this.addReaderToolbarButton(reader),
      ),
    );
  }

  static registerMainToolbarButton(win: _ZoteroTypes.MainWindow) {
    const toolbar = win.document.getElementById("zotero-items-toolbar");
    if (!toolbar) {
      this.observeMainToolbarContainer(win);
      return;
    }
    this.ensureMainToolbarButton(win, toolbar);
    this.observeMainToolbar(win, toolbar as XULElement);
  }

  static registerToolsMenu(win: _ZoteroTypes.MainWindow) {
    const popup = win.document.getElementById("menu_ToolsPopup");
    if (!popup) {
      this.observeToolsMenuContainer(win);
      return;
    }

    this.ensureToolsMenuItems(win, popup as XUL.MenuPopup);
    this.observeToolsMenu(win, popup as XUL.MenuPopup);
  }

  static registerReaderToolbarButton() {
    Zotero.Reader.registerEventListener(
      "renderToolbar",
      ({ reader, doc, append }) => {
        this.addReaderToolbarButton(reader, doc, append);
      },
      addon.data.config.addonID,
    );
  }

  static addReaderToolbarButton(
    reader: _ZoteroTypes.ReaderInstance,
    doc?: Document,
    append?: (node: Node) => void,
  ) {
    if (reader.type !== "pdf") {
      return;
    }

    const targetDoc =
      doc ?? reader._iframe?.contentDocument ?? reader._iframeWindow?.document;
    if (!targetDoc || targetDoc.getElementById(readerButtonId)) {
      return;
    }

    const button = ztoolkit.UI.createElement(targetDoc, "button", {
      namespace: "html",
      id: readerButtonId,
      attributes: {
        class: "toolbar-button roam-reader-button",
        type: "button",
        title: "Jump to a random page",
        "aria-label": "Jump to a random page",
      },
      properties: {
        innerText: "",
      },
      listeners: [
        {
          type: "click",
          listener: () => {
            void this.jumpToRandomPage(reader);
          },
        },
      ],
    });

    const icon = targetDoc.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 16 16");
    icon.setAttribute("width", "16");
    icon.setAttribute("height", "16");
    icon.setAttribute("aria-hidden", "true");
    icon.style.width = "1em";
    icon.style.height = "1em";
    icon.style.fill = "none";
    icon.innerHTML =
      '<rect x="2" y="2" width="12" height="12" rx="2.5" stroke="currentColor" stroke-width="1.2"/><circle cx="5" cy="5" r="0.9" fill="currentColor"/><circle cx="8" cy="8" r="0.9" fill="currentColor"/><circle cx="11" cy="11" r="0.9" fill="currentColor"/>';
    button.appendChild(icon);

    if (append) {
      append(button);
    } else {
      const anchor =
        targetDoc.querySelector(".toolbar-button.context-pane-toggle") ??
        targetDoc.getElementById("read-aloud") ??
        targetDoc.querySelector(".toolbar-button");
      if (anchor?.parentNode) {
        anchor.parentNode.insertBefore(button, anchor);
      } else {
        targetDoc.documentElement?.appendChild(button);
      }
    }

    this.observeReaderToolbar(reader, targetDoc);
  }

  static async openRandomPdf(win: _ZoteroTypes.MainWindow) {
    const item = await this.getRandomLibraryItem(win);
    if (!item) {
      ztoolkit.getGlobal("alert")("No library items were found.");
      return;
    }

    await win.ZoteroPane.viewItems([item]);
  }

  static async openRandomCollectionItem(win: _ZoteroTypes.MainWindow) {
    const item = await this.getRandomCollectionItem(win);
    if (!item) {
      ztoolkit.getGlobal("alert")(
        "No items found in the selected collection or its subcollections.",
      );
      return;
    }

    await win.ZoteroPane.viewItems([item]);
  }

  static async jumpToRandomPage(reader: _ZoteroTypes.ReaderInstance) {
    await reader._waitForReader();
    const internalReader = (reader as any)._internalReader;
    await internalReader?._primaryView?.initializedPromise;
    await this.waitForReaderPaint();

    const primaryWindow = internalReader?._primaryView?._iframeWindow as
      | ReaderPdfWindow
      | undefined;
    const pdfViewer = primaryWindow?.PDFViewerApplication?.pdfViewer as any;
    const pageCount = pdfViewer?.pagesCount ?? pdfViewer?._pages?.length;

    if (!Number.isInteger(pageCount) || !pageCount || pageCount < 1) {
      ztoolkit.getGlobal("alert")(
        "The active PDF reader is not ready for page navigation.",
      );
      return;
    }

    const pageIndex = Math.floor(Math.random() * pageCount);
    await reader.navigate({ pageIndex });
  }

  private static observeReaderToolbar(
    reader: _ZoteroTypes.ReaderInstance,
    doc: Document,
  ) {
    if (this.readerToolbarObservers.has(reader)) {
      return;
    }

    const observer = this.createMutationObserver(doc, () => {
      if (doc.getElementById(readerButtonId)) {
        return;
      }
      this.addReaderToolbarButton(reader, doc);
    });
    if (!observer) {
      return;
    }
    const observerRoot = doc.documentElement;
    if (!observerRoot) {
      return;
    }
    observer.observe(observerRoot, { childList: true, subtree: true });
    this.readerToolbarObservers.add(reader);
  }

  private static ensureMainToolbarButton(
    win: _ZoteroTypes.MainWindow,
    toolbar: Element,
  ) {
    if (win.document.getElementById(toolbarButtonId)) {
      return;
    }

    const button = ztoolkit.UI.createElement(win.document, "toolbarbutton", {
      namespace: "xul",
      id: toolbarButtonId,
      attributes: {
        class: "zotero-tb-button",
        label: "",
        tooltiptext: "Open a random library item",
        image: getRoamIcon(),
        tabindex: "-1",
      },
      listeners: [
        {
          type: "command",
          listener: () => {
            void this.openRandomPdf(win);
          },
        },
      ],
    });

    const diceButton = ztoolkit.UI.createElement(
      win.document,
      "toolbarbutton",
      {
        namespace: "xul",
        id: collectionDiceButtonId,
        attributes: {
          class: "zotero-tb-button",
          label: "",
          tooltiptext: "Open a random item in this collection",
          image: getDiceIcon(),
          tabindex: "-1",
        },
        listeners: [
          {
            type: "command",
            listener: () => {
              void this.openRandomCollectionItem(win);
            },
          },
        ],
      },
    );

    const spacer = win.document.querySelector("#zotero-items-toolbar spacer");
    toolbar.insertBefore(button, spacer);
    toolbar.insertBefore(diceButton, spacer);
  }

  private static observeMainToolbar(
    win: _ZoteroTypes.MainWindow,
    toolbar: XULElement,
  ) {
    if (this.mainToolbarObservers.has(toolbar)) {
      return;
    }

    const observer = this.createMutationObserver(win.document, () => {
      this.ensureMainToolbarButton(win, toolbar);
    });
    if (!observer) {
      return;
    }
    observer.observe(toolbar, { childList: true, subtree: true });
    this.mainToolbarObservers.add(toolbar);
  }

  private static ensureToolsMenuItems(
    win: _ZoteroTypes.MainWindow,
    popup: XUL.MenuPopup,
  ) {
    if (win.document.getElementById("roam-tools-random-file")) {
      return;
    }

    popup.appendChild(
      ztoolkit.UI.createElement(win.document, "menuitem", {
        namespace: "xul",
        id: "roam-tools-random-file",
        attributes: {
          class: "menuitem-iconic",
          label: "Roam: Open Random Item",
          image: getRoamIcon(),
        },
        listeners: [
          {
            type: "command",
            listener: () => {
              void this.openRandomPdf(win);
            },
          },
        ],
      }),
    );

    popup.appendChild(
      ztoolkit.UI.createElement(win.document, "menuitem", {
        namespace: "xul",
        id: "roam-tools-collection-dice",
        attributes: {
          class: "menuitem-iconic",
          label: "Roam: Random Item in Collection",
          image: getDiceIcon(),
        },
        listeners: [
          {
            type: "command",
            listener: () => {
              void this.openRandomCollectionItem(win);
            },
          },
        ],
      }),
    );

    popup.appendChild(
      ztoolkit.UI.createElement(win.document, "menuitem", {
        namespace: "xul",
        id: "roam-tools-random-page",
        attributes: {
          class: "menuitem-iconic",
          label: "Roam: Random Page",
          image: getRoamIcon(),
        },
        listeners: [
          {
            type: "command",
            listener: () => {
              void this.jumpToCurrentReaderRandomPage(win);
            },
          },
        ],
      }),
    );
  }

  private static observeToolsMenu(
    win: _ZoteroTypes.MainWindow,
    popup: XUL.MenuPopup,
  ) {
    if (this.toolsMenuObservers.has(popup)) {
      return;
    }

    const observer = this.createMutationObserver(win.document, () => {
      this.ensureToolsMenuItems(win, popup);
    });
    if (!observer) {
      return;
    }
    observer.observe(popup, { childList: true, subtree: true });
    popup.addEventListener("popupshowing", () => {
      this.ensureToolsMenuItems(win, popup);
    });
    this.toolsMenuObservers.add(popup);
  }

  private static observeMainToolbarContainer(win: _ZoteroTypes.MainWindow) {
    if (this.pendingMainToolbarWindows.has(win)) {
      return;
    }

    const observer = this.createMutationObserver(win.document, () => {
      const toolbar = win.document.getElementById("zotero-items-toolbar");
      if (!toolbar) {
        return;
      }
      this.pendingMainToolbarWindows.delete(win);
      this.ensureMainToolbarButton(win, toolbar);
      this.observeMainToolbar(win, toolbar as XULElement);
    });
    if (!observer) {
      return;
    }

    const root = win.document.documentElement;
    if (!root) {
      return;
    }

    observer.observe(root, { childList: true, subtree: true });
    this.pendingMainToolbarWindows.add(win);
  }

  private static observeToolsMenuContainer(win: _ZoteroTypes.MainWindow) {
    if (this.pendingToolsMenuWindows.has(win)) {
      return;
    }

    const observer = this.createMutationObserver(win.document, () => {
      const popup = win.document.getElementById("menu_ToolsPopup");
      if (!popup) {
        return;
      }
      this.pendingToolsMenuWindows.delete(win);
      this.ensureToolsMenuItems(win, popup as XUL.MenuPopup);
      this.observeToolsMenu(win, popup as XUL.MenuPopup);
    });
    if (!observer) {
      return;
    }

    const root = win.document.documentElement;
    if (!root) {
      return;
    }

    observer.observe(root, { childList: true, subtree: true });
    this.pendingToolsMenuWindows.add(win);
  }

  static async jumpToCurrentReaderRandomPage(win: _ZoteroTypes.MainWindow) {
    const reader = Zotero.Reader.getByTabID(win.Zotero_Tabs.selectedID);
    if (!reader || reader.type !== "pdf") {
      ztoolkit.getGlobal("alert")(
        "Open a PDF reader tab before jumping to a random page.",
      );
      return;
    }

    await this.jumpToRandomPage(reader);
  }

  private static async getRandomLibraryItem(
    win: _ZoteroTypes.MainWindow,
  ): Promise<Zotero.Item | undefined> {
    const currentTreeRow = Zotero.CollectionTreeCache.lastTreeRow;
    if (currentTreeRow) {
      const searchResultIDs = await currentTreeRow.getSearchResults();
      const searchResultItems = searchResultIDs
        .map((itemID) => Zotero.Items.get(itemID))
        .filter((item): item is Zotero.Item => item?.isRegularItem() ?? false);

      if (searchResultItems.length) {
        return searchResultItems[
          Math.floor(Math.random() * searchResultItems.length)
        ];
      }
    }

    const selectedCollection = win.ZoteroPane.getSelectedCollection();
    const items = selectedCollection
      ? selectedCollection
          .getChildItems()
          .filter((item) => item.isRegularItem())
      : (
          await Zotero.Items.getAll(
            win.ZoteroPane.getSelectedLibraryID(),
            true,
            false,
          )
        ).filter((item) => item.isRegularItem());

    if (!items.length) {
      return undefined;
    }

    return items[Math.floor(Math.random() * items.length)];
  }

  private static async getRandomCollectionItem(
    win: _ZoteroTypes.MainWindow,
  ): Promise<Zotero.Item | undefined> {
    const selectedCollection = win.ZoteroPane.getSelectedCollection();
    if (!selectedCollection) {
      return this.getRandomLibraryItem(win);
    }

    const items = await this.collectItemsRecursively(selectedCollection.id);
    if (!items.length) {
      return undefined;
    }

    return items[Math.floor(Math.random() * items.length)];
  }

  private static async collectItemsRecursively(
    collectionID: number,
  ): Promise<Zotero.Item[]> {
    const collection = Zotero.Collections.get(collectionID);
    if (!collection) {
      return [];
    }

    const items = collection
      .getChildItems()
      .filter((item) => item.isRegularItem());

    const childCollections = Zotero.Collections.getByParent(collectionID);
    for (const child of childCollections) {
      const childItems = await this.collectItemsRecursively(child.id);
      items.push(...childItems);
    }

    return items;
  }

  private static createMutationObserver(
    doc: Document,
    callback: MutationCallback,
  ): MutationObserver | undefined {
    const observerCtor = doc.defaultView?.MutationObserver;
    if (!observerCtor) {
      return undefined;
    }

    return new observerCtor(callback);
  }

  private static async waitForReaderPaint() {
    await Zotero.Promise.delay(50);
    await Zotero.Promise.delay(50);
  }
}
