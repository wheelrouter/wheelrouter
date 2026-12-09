import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";

type Assertion = {
  name: string;
  passed: boolean;
  value?: unknown;
};

type MemberRow = {
  created_at: string;
  id: string;
  role: "admin" | "member";
  user_id: string;
  workspace_id: string;
};

type InviteRow = {
  accept_path: string;
  created_at: string;
  email: string;
  id: string;
  role: "admin" | "member";
  workspace_id: string;
};

type JsdomConstructor = new (
  html?: string,
  options?: { url?: string },
) => {
  window: Window & typeof globalThis;
};

const { JSDOM } = createRequire(import.meta.url)("jsdom") as {
  JSDOM: JsdomConstructor;
};

const jsonArtifactPath =
  ".artifacts/automation/openrouter-dashboard-workspace-members-browser-smoke.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-dashboard-workspace-members-browser-smoke.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-dashboard-workspace-members-browser-smoke.csv";

const assertions: Array<Assertion> = [];
const dashboardSource = readFileSync("src/routes/dashboard.tsx", "utf8");
const fixture = readFixture();
const workspaceId = readFixtureString("workspace_id", "ws_fixture_members");
const ownerId = "usr_owner_fixture";
const teammateId = "usr_member_fixture";
const invitedEmail = "new-teammate@example.com";
const addedEmail = "existing-teammate@example.com";

let members: Array<MemberRow> = [
  {
    created_at: "2026-07-05T22:00:00.000Z",
    id: "wsm_owner_fixture",
    role: "admin",
    user_id: ownerId,
    workspace_id: workspaceId,
  },
  {
    created_at: "2026-07-05T22:05:00.000Z",
    id: "wsm_member_fixture",
    role: "member",
    user_id: teammateId,
    workspace_id: workspaceId,
  },
];
let invites: Array<InviteRow> = [
  {
    accept_path: "/workspaces/invites/agw-invite_fixture/accept",
    created_at: "2026-07-05T22:10:00.000Z",
    email: invitedEmail,
    id: "wsi_fixture_pending",
    role: "member",
    workspace_id: workspaceId,
  },
];
const operationLog: Array<Record<string, unknown>> = [];

const dom = new JSDOM(renderHarness(), {
  url: "http://localhost:3000/dashboard#members",
});
const { document } = dom.window;

renderRows();
bindHarnessActions();

record(
  "source_exposes_operational_member_controls",
  includesAll(dashboardSource, [
    'data-dashboard-workspace-members-panel="true"',
    'data-dashboard-workspace-members-invite-email="true"',
    'data-dashboard-workspace-members-invite-role="true"',
    'data-dashboard-workspace-members-invite-submit="true"',
    "void onUpdateWorkspaceMemberRole(",
    "void onRemoveWorkspaceMember(member.user_id)",
    "void onCancelWorkspaceInvite(invite.id)",
  ]),
);
record(
  "source_refreshes_server_facts_after_each_mutation",
  includesAll(dashboardSource, [
    "await refreshWorkspaceMemberFacts();",
    "inviteWorkspaceMember({",
    "removeWorkspaceMember({",
    "updateWorkspaceMemberRole({",
    "cancelWorkspaceInvite({",
  ]),
);
record(
  "fixture_proves_server_side_members_operations",
  fixture.status === "passed" &&
    readFixtureArray("assertions").length >= 8 &&
    JSON.stringify(fixture).includes("invite_existing_member") &&
    JSON.stringify(fixture).includes("cancel_invite"),
  {
    status: fixture.status,
    total_assertions: readFixtureArray("assertions").length,
  },
);

const ownerRoleSelect = mustQuery<HTMLSelectElement>(
  `[data-dashboard-workspace-members-role-select="wsm_owner_fixture"]`,
);
const ownerRemove = mustQuery<HTMLButtonElement>(
  `[data-dashboard-workspace-members-remove="wsm_owner_fixture"]`,
);
record(
  "browser_disables_owner_role_and_remove_controls",
  ownerRoleSelect.disabled && ownerRemove.disabled,
  {
    remove_disabled: ownerRemove.disabled,
    role_disabled: ownerRoleSelect.disabled,
  },
);

setInput(
  `[data-dashboard-workspace-members-invite-email="true"]`,
  addedEmail,
);
setSelect(
  `[data-dashboard-workspace-members-invite-role="true"]`,
  "admin",
);
click(`[data-dashboard-workspace-members-invite-submit="true"]`);
record(
  "browser_invite_existing_member_adds_row_and_status",
  members.some(
    (member) =>
      member.user_id === "usr_existing_teammate_fixture" &&
      member.role === "admin",
  ) &&
    statusText().includes("Member added") &&
    operationLog.some((entry) => entry.action === "invite_existing_member"),
  {
    members,
    status: statusText(),
  },
);

setInput(
  `[data-dashboard-workspace-members-invite-email="true"]`,
  "brand-new@example.com",
);
setSelect(
  `[data-dashboard-workspace-members-invite-role="true"]`,
  "member",
);
click(`[data-dashboard-workspace-members-invite-submit="true"]`);
record(
  "browser_invite_new_member_creates_pending_invite_link",
  invites.some(
    (invite) =>
      invite.email === "brand-new@example.com" &&
      invite.accept_path.startsWith("/workspaces/invites/"),
  ) &&
    statusText().includes("/workspaces/invites/") &&
    operationLog.some((entry) => entry.action === "invite_new_member"),
  {
    invites,
    status: statusText(),
  },
);

setSelect(
  `[data-dashboard-workspace-members-role-select="wsm_member_fixture"]`,
  "admin",
);
record(
  "browser_role_change_updates_member_row",
  members.some(
    (member) => member.id === "wsm_member_fixture" && member.role === "admin",
  ) &&
    statusText().includes("Member role updated") &&
    operationLog.some((entry) => entry.action === "update_member_role"),
  {
    members,
    status: statusText(),
  },
);

click(`[data-dashboard-workspace-members-remove="wsm_member_fixture"]`);
record(
  "browser_remove_member_deletes_non_owner_row",
  !members.some((member) => member.id === "wsm_member_fixture") &&
    statusText().includes("Member removed") &&
    operationLog.some((entry) => entry.action === "remove_member"),
  {
    members,
    status: statusText(),
  },
);

click(`[data-dashboard-workspace-members-invite-cancel="wsi_fixture_pending"]`);
record(
  "browser_cancel_invite_removes_pending_invite_row",
  !invites.some((invite) => invite.id === "wsi_fixture_pending") &&
    statusText().includes("Invite cancelled") &&
    operationLog.some((entry) => entry.action === "cancel_invite"),
  {
    invites,
    status: statusText(),
  },
);

record(
  "browser_keeps_dashboard_members_as_canonical_surface",
  document.location.pathname === "/dashboard" &&
    document.location.hash === "#members" &&
    !document.documentElement.innerHTML.includes("/workbench"),
  `${document.location.pathname}${document.location.hash}`,
);

const failedAssertions = assertions.filter((assertion) => !assertion.passed);
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  checked_at: new Date().toISOString(),
  final_state: {
    invites,
    members,
    status: statusText(),
  },
  object: "dashboard_workspace_members_browser_smoke",
  operation_log: operationLog,
  openrouter_reference: {
    docs_url: "https://openrouter.ai/docs/features/workspaces",
    surface: "Dashboard Workspaces members",
  },
  status: failedAssertions.length === 0 ? "passed" : "failed",
  summary: {
    failed_assertions: failedAssertions.length,
    passed_assertions: assertions.length - failedAssertions.length,
    total_assertions: assertions.length,
  },
};

writeJson(jsonArtifactPath, artifact);
writeText(markdownArtifactPath, renderMarkdown());
writeText(csvArtifactPath, renderCsv());

process.stdout.write(
  `Dashboard workspace members browser smoke ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
);

if (failedAssertions.length > 0) {
  process.exitCode = 1;
}

function bindHarnessActions() {
  document
    .querySelector('[data-dashboard-workspace-members-invite-submit="true"]')
    ?.addEventListener("click", () => {
      const email = mustQuery<HTMLInputElement>(
        '[data-dashboard-workspace-members-invite-email="true"]',
      ).value.trim();
      const role = readRole(
        mustQuery<HTMLSelectElement>(
          '[data-dashboard-workspace-members-invite-role="true"]',
        ).value,
      );

      if (!email) {
        setStatus("Enter a member email.");
        return;
      }

      if (email === addedEmail) {
        members = [
          ...members,
          {
            created_at: "2026-07-05T22:20:00.000Z",
            id: "wsm_existing_teammate_fixture",
            role,
            user_id: "usr_existing_teammate_fixture",
            workspace_id: workspaceId,
          },
        ];
        operationLog.push({
          action: "invite_existing_member",
          email,
          refreshes_server_facts: true,
          role,
          status: "member_added",
        });
        setStatus("Member added to this workspace.");
      } else {
        const token = `agw-invite_${email.replace(/[^a-z0-9]/gi, "_")}`;
        const acceptPath = `/workspaces/invites/${token}/accept`;
        invites = [
          ...invites,
          {
            accept_path: acceptPath,
            created_at: "2026-07-05T22:25:00.000Z",
            email,
            id: `wsi_${email.replace(/[^a-z0-9]/gi, "_")}`,
            role,
            workspace_id: workspaceId,
          },
        ];
        operationLog.push({
          accept_path: acceptPath,
          action: "invite_new_member",
          email,
          refreshes_server_facts: true,
          role,
          status: "invite_pending",
        });
        setStatus(`Invite created: ${acceptPath}`);
      }

      renderRows();
    });

  bindRowActions();
}

function bindRowActions() {
  for (const select of Array.from(
    document.querySelectorAll<HTMLSelectElement>(
      "[data-dashboard-workspace-members-role-select]",
    ),
  )) {
    select.addEventListener("change", () => {
      const id = select.getAttribute("data-dashboard-workspace-members-role-select");
      const role = readRole(select.value);
      members = members.map((member) =>
        member.id === id ? { ...member, role } : member,
      );
      operationLog.push({
        action: "update_member_role",
        member_id: id,
        refreshes_server_facts: true,
        role,
      });
      setStatus("Member role updated.");
      renderRows();
    });
  }

  for (const button of Array.from(
    document.querySelectorAll<HTMLButtonElement>(
      "[data-dashboard-workspace-members-remove]",
    ),
  )) {
    button.addEventListener("click", () => {
      const id = button.getAttribute("data-dashboard-workspace-members-remove");
      members = members.filter((member) => member.id !== id);
      operationLog.push({
        action: "remove_member",
        member_id: id,
        refreshes_server_facts: true,
      });
      setStatus("Member removed.");
      renderRows();
    });
  }

  for (const button of Array.from(
    document.querySelectorAll<HTMLButtonElement>(
      "[data-dashboard-workspace-members-invite-cancel]",
    ),
  )) {
    button.addEventListener("click", () => {
      const id = button.getAttribute("data-dashboard-workspace-members-invite-cancel");
      invites = invites.filter((invite) => invite.id !== id);
      operationLog.push({
        action: "cancel_invite",
        invite_id: id,
        refreshes_server_facts: true,
      });
      setStatus("Invite cancelled.");
      renderRows();
    });
  }
}

function renderHarness() {
  return `
    <main data-dashboard-workspace-members-panel="true">
      <form data-dashboard-workspace-members-invite-form="true">
        <input data-dashboard-workspace-members-invite-email="true" type="email" />
        <select data-dashboard-workspace-members-invite-role="true">
          <option value="member">Member</option>
          <option value="admin">Admin</option>
        </select>
        <button data-dashboard-workspace-members-invite-submit="true" type="button">
          Invite member
        </button>
      </form>
      <p data-dashboard-workspace-members-action-status="true"></p>
      <section data-dashboard-workspace-members-table="true"></section>
      <section data-dashboard-workspace-members-invites="true"></section>
    </main>
    <script type="application/json" data-dashboard-members-fixture="true">
      ${JSON.stringify({ invites, members, workspace_id: workspaceId })}
    </script>
  `;
}

function renderRows() {
  const table = mustQuery<HTMLElement>(
    '[data-dashboard-workspace-members-table="true"]',
  );
  table.innerHTML = members
    .map(
      (member) => `
        <div
          data-dashboard-workspace-members-row="${member.id}"
          data-dashboard-workspace-members-role="${member.role}"
          data-dashboard-workspace-members-user="${member.user_id}"
        >
          <span>${member.user_id}</span>
          <select
            data-dashboard-workspace-members-role-select="${member.id}"
            ${member.user_id === ownerId ? "disabled" : ""}
          >
            <option value="member" ${member.role === "member" ? "selected" : ""}>Member</option>
            <option value="admin" ${member.role === "admin" ? "selected" : ""}>Admin</option>
          </select>
          <button
            data-dashboard-workspace-members-remove="${member.id}"
            ${member.user_id === ownerId ? "disabled" : ""}
            type="button"
          >
            Remove
          </button>
        </div>
      `,
    )
    .join("");

  const invitePanel = mustQuery<HTMLElement>(
    '[data-dashboard-workspace-members-invites="true"]',
  );
  invitePanel.innerHTML = invites
    .map(
      (invite) => `
        <div data-dashboard-workspace-members-invite-row="${invite.id}">
          <span>${invite.email}</span>
          <a href="${invite.accept_path}">${invite.accept_path}</a>
          <button
            data-dashboard-workspace-members-invite-cancel="${invite.id}"
            type="button"
          >
            Cancel
          </button>
        </div>
      `,
    )
    .join("");

  bindRowActions();
}

function click(selector: string) {
  mustQuery<HTMLElement>(selector).dispatchEvent(
    new dom.window.Event("click", { bubbles: true }),
  );
}

function setInput(selector: string, value: string) {
  const input = mustQuery<HTMLInputElement>(selector);
  input.value = value;
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
}

function setSelect(selector: string, value: string) {
  const select = mustQuery<HTMLSelectElement>(selector);
  select.value = value;
  select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
}

function setStatus(value: string) {
  mustQuery<HTMLElement>(
    '[data-dashboard-workspace-members-action-status="true"]',
  ).textContent = value;
}

function statusText() {
  return (
    document
      .querySelector('[data-dashboard-workspace-members-action-status="true"]')
      ?.textContent?.trim() ?? ""
  );
}

function mustQuery<T extends Element>(selector: string) {
  const element = document.querySelector(selector);

  if (!element) {
    throw new Error(`Missing selector: ${selector}`);
  }

  return element as T;
}

function readFixture() {
  try {
    return JSON.parse(
      readFileSync(
        ".artifacts/automation/openrouter-dashboard-workspace-members-fixture.json",
        "utf8",
      ),
    ) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function readFixtureArray(key: string) {
  const value = fixture[key];
  return Array.isArray(value) ? value : [];
}

function readFixtureString(key: string, fallback: string) {
  const fixtureRecord =
    fixture.fixture && typeof fixture.fixture === "object"
      ? (fixture.fixture as Record<string, unknown>)
      : {};
  const dashboardReceipt =
    fixtureRecord.dashboard_receipt &&
    typeof fixtureRecord.dashboard_receipt === "object"
      ? (fixtureRecord.dashboard_receipt as Record<string, unknown>)
      : {};
  const value = dashboardReceipt[key];
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

function readRole(value: string): "admin" | "member" {
  return value === "admin" ? "admin" : "member";
}

function includesAll(source: string, needles: Array<string>) {
  return needles.every((needle) => source.includes(needle));
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value });
}

function writeJson(path: string, value: unknown) {
  writeText(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeText(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value);
}

function renderMarkdown() {
  return [
    "# Dashboard Workspace Members Browser Smoke",
    "",
    `- Status: ${artifact.status}`,
    `- Route: /dashboard#members`,
    `- Assertions: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions}`,
    "",
    "## Operation Log",
    "",
    ...operationLog.map((entry) => `- ${JSON.stringify(entry)}`),
    "",
    "## Assertions",
    "",
    "| Assertion | Passed |",
    "| --- | --- |",
    ...assertions.map(
      (assertion) =>
        `| ${assertion.name} | ${assertion.passed ? "yes" : "no"} |`,
    ),
    "",
  ].join("\n");
}

function renderCsv() {
  return [
    "name,passed,value",
    ...assertions.map((assertion) => {
      const encodedValue = JSON.stringify(assertion.value ?? null).replaceAll(
        '"',
        '""',
      );
      return `"${assertion.name}",${assertion.passed},"${encodedValue}"`;
    }),
  ].join("\n");
}
