import { DEBOUNCE_MS, LOGIN_KEYWORDS, PASSWORD_HINTS, USER_HINTS } from "./constants";

type FormMeta = {
  method: string;
  action: string;
  hasPassword: boolean;
  fieldNames: string[];
  buttonText?: string;
};

let lastEventAt = 0;
const observedForms = new WeakSet<HTMLFormElement>();

const normalize = (text: string): string => text.toLowerCase().trim();

const sendContentEvent = (eventType: string, detail: Record<string, unknown>): void => {
  const now = Date.now();
  if (now - lastEventAt < DEBOUNCE_MS) {
    return;
  }

  lastEventAt = now;

  console.debug("[Session Switcher] content event", eventType, { url: window.location.href, detail });

  chrome.runtime
    .sendMessage({
      action: "contentEvent",
      eventType,
      detail,
      timestamp: now,
      url: window.location.href,
      title: document.title,
    })
    .catch((error) => console.warn("Session Switcher content script: sendMessage failed", error));
};

const isLoginButton = (button: HTMLButtonElement | HTMLInputElement | null): boolean => {
  if (!button) return false;

  const type = normalize(button.getAttribute("type") || "");
  const text = normalize((button.textContent || button.getAttribute("value") || "").slice(0, 40));

  if (type === "submit") return true;
  return LOGIN_KEYWORDS.some((kw) => text.includes(kw));
};

const isLoginInput = (input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): boolean => {
  const type = normalize(input.getAttribute("type") || "");
  const name = normalize(input.getAttribute("name") || "");
  const id = normalize(input.getAttribute("id") || "");
  const placeholder = normalize(input.getAttribute("placeholder") || "");

  if (type === "password") return true;
  const textToCheck = `${name} ${id} ${placeholder}`;
  return PASSWORD_HINTS.some((kw) => textToCheck.includes(kw)) || USER_HINTS.some((kw) => textToCheck.includes(kw));
};

const isLoginForm = (form: HTMLFormElement): boolean => {
  const inputs = Array.from(form.elements).filter((el): el is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
    ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName)
  );

  const hasPassword = inputs.some((input) => isLoginInput(input) && (input as HTMLInputElement).type === "password");
  const hasLoginHints = inputs.some((input) => isLoginInput(input));
  const hasLoginButton = !!form.querySelector("button, input[type=submit]");

  return hasPassword || (hasLoginHints && hasLoginButton);
};

const getFormMeta = (form: HTMLFormElement, submitter?: HTMLElement | null): FormMeta => {
  const inputs = Array.from(form.elements).filter((el): el is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
    ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName)
  );

  const fieldNames = inputs
    .map((i) => normalize(i.name || i.id || i.placeholder || ""))
    .filter(Boolean)
    .slice(0, 15);

  return {
    method: (form.method || "GET").toUpperCase(),
    action: form.action || window.location.href,
    hasPassword: inputs.some((i) => isLoginInput(i) && (i as HTMLInputElement).type === "password"),
    fieldNames,
    buttonText: submitter?.textContent?.trim() || undefined,
  };
};

const gatherNearbyInputs = (start: HTMLElement): (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[] => {
  const collected: (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[] = [];
  const seen = new Set<Element>();

  let current: HTMLElement | null = start;
  let depth = 0;
  while (current && depth < 5) {
    const inputs = Array.from(
      current.querySelectorAll("input, select, textarea")
    ) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[];
    inputs.forEach((input) => {
      if (!seen.has(input)) {
        seen.add(input);
        collected.push(input);
      }
    });
    current = current.parentElement;
    depth += 1;
  }

  return collected.slice(0, 25);
};

const buildAdHocMeta = (origin: HTMLElement, submitter?: HTMLElement | null): FormMeta => {
  const inputs = gatherNearbyInputs(origin);
  const fieldNames = inputs
    .map((i) => normalize(i.name || i.id || i.placeholder || ""))
    .filter(Boolean)
    .slice(0, 15);

  return {
    method: "N/A",
    action: window.location.href,
    hasPassword: inputs.some((i) => isLoginInput(i) && (i as HTMLInputElement).type === "password"),
    fieldNames,
    buttonText: submitter?.textContent?.trim() || submitter?.getAttribute("value") || undefined,
  };
};

const handleFormSubmit = (event: SubmitEvent): void => {
  const form = event.target as HTMLFormElement | null;
  if (!form || !isLoginForm(form)) return;

  const meta = getFormMeta(form, (event.submitter as HTMLElement | null) || null);
  sendContentEvent("loginAttempt", meta);
};

const handleLoginClick = (event: MouseEvent): void => {
  const target = event.target as HTMLElement | null;
  if (!target) return;

  const button = (target.closest("button, input[type=submit]") as HTMLButtonElement | HTMLInputElement | null) || null;
  const form = target.closest("form");
  const looksLikeLoginButton = isLoginButton(button);
  const formLooksLogin = form ? isLoginForm(form) : false;
  const hasNearbyPassword = gatherNearbyInputs(target).some(
    (i) => isLoginInput(i) && (i as HTMLInputElement).type === "password"
  );

  // Decide if this click is a likely login attempt
  if (form && formLooksLogin && looksLikeLoginButton) {
    const meta = getFormMeta(form, button);
    sendContentEvent("loginAttempt", meta);
    return;
  }

  if (looksLikeLoginButton || hasNearbyPassword) {
    const meta = buildAdHocMeta(target, button);
    sendContentEvent("loginAttempt", meta);
  }
};

const handleKeydown = (event: KeyboardEvent): void => {
  if (event.key !== "Enter") return;
  const target = event.target as HTMLElement | null;
  if (!target) return;

  const input = target.closest("input, textarea, select") as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
  if (!input || !isLoginInput(input)) return;

  const form = input.closest("form");
  if (form && isLoginForm(form)) {
    const meta = getFormMeta(form, input);
    sendContentEvent("loginAttempt", meta);
    return;
  }

  const meta = buildAdHocMeta(target, input);
  sendContentEvent("loginAttempt", meta);
};

const attachFormListeners = (): void => {
  const forms = Array.from(document.forms) as HTMLFormElement[];
  forms.forEach((form) => {
    if (observedForms.has(form)) return;
    if (!isLoginForm(form)) return;

    form.addEventListener("submit", handleFormSubmit, true);
    observedForms.add(form);
    console.debug("[Session Switcher] login form observed", { action: form.action, method: form.method, url: window.location.href });
  });
};

const initListeners = (): void => {
  // console.info("[Session Switcher] content script loaded", { url: window.location.href });
  attachFormListeners();
  document.addEventListener("click", handleLoginClick, true);
  document.addEventListener("keydown", handleKeydown, true);

  const observer = new MutationObserver((mutations) => {
    const addedNodes = mutations.flatMap((m) => Array.from(m.addedNodes));
    const hasNewFormOrButton = addedNodes.some(
      (node) =>
        node.nodeName === "FORM" ||
        (node instanceof HTMLElement && (node.querySelector("form") || node.querySelector("button, input[type=submit]")))
    );

    if (hasNewFormOrButton) {
      attachFormListeners();
    }
  });

  observer.observe(document.documentElement || document.body, { childList: true, subtree: true });
};

if (document.readyState === "complete" || document.readyState === "interactive") {
  initListeners();
} else {
  document.addEventListener("DOMContentLoaded", initListeners, { once: true });
}
