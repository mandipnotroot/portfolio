/*
 * A small command line over the page. It holds no content of its own: every
 * answer is read from the markup in index.html, so editing the page keeps the
 * terminal in sync, and navigation commands simply scroll to the real section.
 */

interface Command {
  summary: string;
  run: (args: string[]) => void;
}

const HISTORY_LIMIT = 30;

function text(selector: string): string {
  return document.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

export function initTerminal(reducedMotion: boolean): () => void {
  const dialog = document.querySelector<HTMLDialogElement>("dialog.term");
  const openButton = document.querySelector<HTMLButtonElement>(".topbar-term");
  const log = dialog?.querySelector<HTMLElement>(".term-log");
  const form = dialog?.querySelector<HTMLFormElement>(".term-form");
  const input = dialog?.querySelector<HTMLInputElement>(".term-input");
  const quick = dialog?.querySelector<HTMLElement>(".term-quick");
  const closeButton = dialog?.querySelector<HTMLButtonElement>(".term-close");
  if (!dialog || !openButton || !log || !form || !input || !quick || !closeButton || !("showModal" in dialog)) {
    return () => {};
  }

  const controller = new AbortController();
  const options = { signal: controller.signal };
  const history: string[] = [];
  let historyIndex = 0;
  let greeted = false;

  const print = (line: string, kind: "out" | "echo" | "err" | "dim" = "out"): void => {
    const row = document.createElement("p");
    row.className = `term-line term-${kind}`;
    row.textContent = line;
    log.append(row);
    log.scrollTop = log.scrollHeight;
  };

  const goTo = (id: string): void => {
    dialog.close();
    const section = document.getElementById(id);
    if (!section) return;
    section.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    section.focus({ preventScroll: true });
  };

  const commands: Record<string, Command> = {
    help: {
      summary: "List commands",
      run: () => {
        for (const [name, command] of Object.entries(commands)) {
          if (command.summary) print(`${name.padEnd(10)}${command.summary}`);
        }
      }
    },
    ls: {
      summary: "List sections",
      run: () => {
        for (const link of document.querySelectorAll<HTMLAnchorElement>(".topbar-nav a")) {
          print(`${link.hash.slice(1)}/`);
        }
        print("cv.pdf");
      }
    },
    whoami: {
      summary: "Who runs this page",
      run: () => {
        print(text("#hero-name"));
        print(text(".hero-role"), "dim");
      }
    },
    about: {
      summary: "Read the profile",
      run: () => {
        print(text(".statement"));
        print(`${text(".location-kicker").padEnd(10)}${text(".location-caption strong")}`, "dim");
        for (const fact of document.querySelectorAll(".fact")) {
          const key = fact.querySelector("dt")?.textContent?.trim() ?? "";
          const value = fact.querySelector("dd")?.textContent?.trim() ?? "";
          print(`${key.padEnd(10)}${value}`, "dim");
        }
      }
    },
    skills: {
      summary: "Print the spec sheet",
      run: () => {
        const rows = Array.from(document.querySelectorAll(".spec tbody tr"), (row) => ({
          index: row.querySelector(".spec-idx")?.textContent?.trim() ?? "",
          name: row.querySelector("th")?.textContent?.trim() ?? "",
          type: row.querySelector(".spec-type")?.textContent?.trim() ?? ""
        }));
        const width = Math.max(0, ...rows.map((row) => row.name.length)) + 2;
        for (const row of rows) {
          print(`${row.index}  ${row.name.padEnd(width)}${row.type}`);
        }
      }
    },
    projects: {
      summary: "List selected work",
      run: () => {
        for (const slab of document.querySelectorAll(".slab")) {
          const title = slab.querySelector(".slab-title")?.textContent?.replace(/\s+/g, " ").trim() ?? "";
          const link = slab.querySelector<HTMLAnchorElement>(".slab-link")?.href ?? "";
          print(title);
          if (link) print(`  ${link}`, "dim");
        }
      }
    },
    contact: {
      summary: "Show channels",
      run: () => {
        for (const link of document.querySelectorAll<HTMLAnchorElement>(".contact-table a")) {
          const key = link.querySelector(".contact-key")?.textContent?.trim() ?? "";
          const value = link.querySelector(".contact-val")?.textContent?.trim() ?? "";
          print(`${key.padEnd(10)}${value}`);
        }
      }
    },
    cv: {
      summary: "Download the CV",
      run: () => {
        print("Downloading cv.pdf", "dim");
        document.querySelector<HTMLAnchorElement>(".cv-link")?.click();
      }
    },
    cd: {
      summary: "Jump to a section, for example cd projects",
      run: (args) => {
        const id = (args[0] ?? "").replace(/\/$/, "");
        if (!id || id === "~" || id === "/") {
          goTo("top");
        } else if (document.querySelector(`.topbar-nav a[href="#${CSS.escape(id)}"]`)) {
          goTo(id);
        } else {
          print(`cd: no such section: ${id}`, "err");
        }
      }
    },
    clear: {
      summary: "Clear the screen",
      run: () => log.replaceChildren()
    },
    exit: {
      summary: "Close the terminal",
      run: () => dialog.close()
    },
    sudo: {
      summary: "",
      run: () => print("guest is not in the sudoers file. This incident will be reported.", "err")
    }
  };

  const execute = (raw: string): void => {
    const line = raw.trim();
    print(`$ ${line}`, "echo");
    if (!line) return;
    history.push(line);
    if (history.length > HISTORY_LIMIT) history.shift();
    historyIndex = history.length;

    const [name = "", ...args] = line.split(/\s+/);
    const command = commands[name.toLowerCase()];
    if (command) {
      command.run(args);
    } else {
      print(`${name}: command not found. Try help.`, "err");
    }
  };

  const complete = (): void => {
    const [name = "", ...rest] = input.value.split(" ");
    if (rest.length === 0) {
      const matches = Object.keys(commands).filter((c) => commands[c]?.summary && c.startsWith(name.toLowerCase()));
      if (matches.length === 1) input.value = `${matches[0]} `;
      else if (matches.length > 1) print(matches.join("  "), "dim");
    } else if (name === "cd") {
      const partial = rest.join(" ");
      const sections = Array.from(document.querySelectorAll<HTMLAnchorElement>(".topbar-nav a"), (a) => a.hash.slice(1));
      const matches = sections.filter((s) => s.startsWith(partial));
      if (matches.length === 1) input.value = `cd ${matches[0]}`;
    }
  };

  for (const name of ["help", "whoami", "skills", "projects", "contact", "cv"]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "term-cmd";
    button.textContent = name;
    button.addEventListener("click", () => execute(name), options);
    quick.append(button);
  }

  const open = (): void => {
    if (dialog.open) return;
    dialog.showModal();
    if (!greeted) {
      greeted = true;
      print(`${text("#hero-name")} / ${text(".hero-role")}`);
      print("Type help to see what this shell can do.", "dim");
    }
    // A coarse pointer means an on-screen keyboard: let the visitor tap a
    // command first rather than covering half the sheet straight away.
    if (!window.matchMedia("(pointer: coarse)").matches) input.focus();
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    execute(input.value);
    input.value = "";
  }, options);

  input.addEventListener("keydown", (event) => {
    if (event.key === "Tab" && input.value) {
      event.preventDefault();
      complete();
    } else if (event.key === "ArrowUp" && history.length > 0) {
      event.preventDefault();
      historyIndex = Math.max(0, historyIndex - 1);
      input.value = history[historyIndex] ?? "";
    } else if (event.key === "ArrowDown" && history.length > 0) {
      event.preventDefault();
      historyIndex = Math.min(history.length, historyIndex + 1);
      input.value = history[historyIndex] ?? "";
    } else if (event.key === "l" && event.ctrlKey) {
      event.preventDefault();
      log.replaceChildren();
    }
  }, options);

  openButton.addEventListener("click", open, options);
  closeButton.addEventListener("click", () => dialog.close(), options);
  // A click on the backdrop lands on the dialog element itself.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  }, options);

  document.addEventListener("keydown", (event) => {
    if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) {
      return;
    }
    event.preventDefault();
    open();
  }, options);

  openButton.hidden = false;

  return () => {
    controller.abort();
    if (dialog.open) dialog.close();
    openButton.hidden = true;
  };
}
