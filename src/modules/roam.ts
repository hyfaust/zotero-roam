type ReaderPdfWindow = Window & {
  PDFViewerApplication?: {
    pdfViewer?: {
      pagesCount?: number;
    };
  };
};

const toolbarButtonId = "roam-random-file-button";
const readerButtonId = "roam-random-page-button";

export class RoamFactory {
  private static readerToolbarObservers = new WeakSet<_ZoteroTypes.ReaderInstance>();
  private static mainToolbarObservers = new WeakSet<XULElement>();
  private static toolsMenuObservers = new WeakSet<XUL.MenuPopup>();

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
      throw new Error("Roam toolbar container was not found.");
    }
    this.ensureMainToolbarButton(win, toolbar);
    this.observeMainToolbar(win, toolbar as XULElement);
  }

  static registerToolsMenu(win: _ZoteroTypes.MainWindow) {
    const popup = win.document.getElementById("menu_ToolsPopup");
    if (!popup) {
      throw new Error("Tools menu popup was not found.");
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
        innerText: "Random Page",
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
    const libraryID = win.ZoteroPane.getSelectedLibraryID();
    const items = await Zotero.Items.getAll(libraryID, false, false);
    const attachments = await Promise.all(
      items.map(async (item) => {
        if (!item.isFileAttachment() || !item.isPDFAttachment()) {
          return undefined;
        }
        return (await item.getFilePathAsync()) ? item : undefined;
      }),
    );
    const eligibleItems = attachments.filter(
      (item): item is Zotero.Item => item !== undefined,
    );

    if (!eligibleItems.length) {
      ztoolkit.getGlobal("alert")(
        "No PDF attachments were found in the selected library.",
      );
      return;
    }

    const item =
      eligibleItems[Math.floor(Math.random() * eligibleItems.length)];
    await win.ZoteroPane.viewItems([item]);
  }

  static async jumpToRandomPage(reader: _ZoteroTypes.ReaderInstance) {
    await reader._waitForReader();
    const internalReader = (reader as any)._internalReader;
    await internalReader?._primaryView?.initializedPromise;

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

    const observer = new MutationObserver(() => {
      if (doc.getElementById(readerButtonId)) {
        return;
      }
      this.addReaderToolbarButton(reader, doc);
    });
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
        label: "Roam",
        tooltiptext: "Open a random PDF attachment",
        image: `chrome://${addon.data.config.addonRef}/content/icons/favicon.png`,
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

    const spacer = win.document.querySelector("#zotero-items-toolbar spacer");
    toolbar.insertBefore(button, spacer);
  }

  private static observeMainToolbar(
    win: _ZoteroTypes.MainWindow,
    toolbar: XULElement,
  ) {
    if (this.mainToolbarObservers.has(toolbar)) {
      return;
    }

    const observer = new MutationObserver(() => {
      this.ensureMainToolbarButton(win, toolbar);
    });
    observer.observe(toolbar, { childList: true, subtree: true });
    this.mainToolbarObservers.add(toolbar);
  }

  private static ensureToolsMenuItems(
    win: _ZoteroTypes.MainWindow,
    popup: XUL.MenuPopup,
  ) {
    if (!win.document.getElementById("roam-tools-random-file")) {
      popup.appendChild(
        ztoolkit.UI.createElement(win.document, "menuitem", {
          namespace: "xul",
          id: "roam-tools-random-file",
          attributes: {
            label: "Roam: Open Random PDF",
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
    }

    if (!win.document.getElementById("roam-tools-random-page")) {
      popup.appendChild(
        ztoolkit.UI.createElement(win.document, "menuitem", {
          namespace: "xul",
          id: "roam-tools-random-page",
          attributes: {
            label: "Roam: Random Page",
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
  }

  private static observeToolsMenu(
    win: _ZoteroTypes.MainWindow,
    popup: XUL.MenuPopup,
  ) {
    if (this.toolsMenuObservers.has(popup)) {
      return;
    }

    const observer = new MutationObserver(() => {
      this.ensureToolsMenuItems(win, popup);
    });
    observer.observe(popup, { childList: true, subtree: true });
    popup.addEventListener("popupshowing", () => {
      this.ensureToolsMenuItems(win, popup);
    });
    this.toolsMenuObservers.add(popup);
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
}
