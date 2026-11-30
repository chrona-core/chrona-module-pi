import * as React from "react";
import * as ui from "@chrona/web-ui";
import type { z } from "zod";
import type { ConfigurationView, modelsOutput } from "./configuration";

type Form = ConfigurationView["form"];
type Models = z.infer<typeof modelsOutput>;
type Check = { state: "checking" | "failed" } | { state: "ready"; models: Models };
type Save = "idle" | "saving" | "clearing" | "saved" | "cleared" | "invalid" | "invalidDirectory" | "saveFailed" | "clearFailed";

const messages = {
  en: {
    execution: "Models and execution",
    checks: "Local checks",
    scope: "These settings apply to new conversations. Existing and queued conversations keep their settings.",
    loading: "Loading Pi settings…",
    loadFailed: "Pi settings could not be read. Check access to the configuration and try again.",
    retryLoad: "Retry loading settings",
    profile: "Pi configuration directory",
    profileHelp: "Use an existing canonical absolute path with no symbolic links. Leave blank to inherit the directory.",
    model: "Model (provider/model ID)",
    listedModel: "Choose a model from the saved directory",
    inherit: "Inherit the selected Pi configuration",
    thinking: "Thinking level",
    current: (value: string | null, source: string) => value === null ? `Current: ${source}` : `Current: ${value} (${source})`,
    levels: { off: "Off", minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Maximum" },
    unknownSource: "Source unavailable",
    unknownExecutable: "Pi executable status unavailable",
    sources: { configuration: "Pi settings", host: "Chrona host", profile: "Pi configuration directory", "pi-default": "Pi default", "host.agentDir": "Chrona host", "env.PI_CODING_AGENT_DIR": "PI_CODING_AGENT_DIR", "default.HOME/.pi/agent": "Service user's default directory" },
    save: "Save Pi settings",
    clear: "Restore inherited settings",
    saving: "Saving Pi settings…",
    clearing: "Restoring inherited settings…",
    saved: "Pi settings saved.",
    cleared: "Inherited Pi settings restored.",
    invalid: "Invalid Pi settings. Check the directory, model ID, and thinking level. Your edits are still here.",
    invalidDirectory: "Use an existing canonical absolute directory without symbolic links.",
    saveFailed: "Could not confirm the save. Your edits are still here. Try saving again.",
    clearFailed: "Could not confirm the restore. Your edits are still here. Try restoring again.",
    check: "Recheck Pi and models",
    checking: "Checking Pi and models…",
    checkFailed: "Could not check Pi and models. Try checking again.",
    checkHelp: "Checks use the saved configuration. To test a model connection, save your settings and send a message in a new conversation.",
    missing: "Pi executable not configured. Configure Pi for the Chrona service and restart Chrona.",
    ready: "Pi startup check passed.",
    unavailable: "Pi startup check failed. Check the Pi version and configuration used by the Chrona service.",
    directoryReady: "Configuration directory is available.",
    directoryUnavailable: "Configuration directory is unavailable. Initialize Pi in the terminal or enter an existing directory above.",
    fallback: "Model availability could not be confirmed. Any listed models come from the saved configuration.",
    noModels: "Pi reported no available models. Run /login in Pi or follow the model provider’s sign-in instructions, then check again.",
    modelCount: (count: number) => `Pi reported ${count.toLocaleString("en")} available ${count === 1 ? "model" : "models"}.`,
    limitedModels: (count: number) => `Showing ${count.toLocaleString("en")} models from Pi’s list. More models may be available.`,
    modelUnavailable: "The current model is missing from Pi’s list. Choose a model from the list or enter its ID.",
    ignoredFile: (name: string) => `Could not read ${name} safely. Check its format, size, and permissions.`,
    badges: { ready: "Ready", missing: "Missing", unavailable: "Unavailable", available: "Available", model: "Model", notice: "Notice" },
  },
  "zh-CN": {
    execution: "模型与执行",
    checks: "本机检查",
    scope: "这些设置适用于新建对话。已有和排队中的对话沿用原设置。",
    loading: "正在读取 Pi 设置…",
    loadFailed: "无法读取 Pi 设置。请检查配置访问权限后重试。",
    retryLoad: "重新读取设置",
    profile: "Pi 配置目录",
    profileHelp: "填写已存在的规范绝对路径，且路径不能包含符号链接。留空继承目录设置。",
    model: "模型（提供方/模型 ID）",
    listedModel: "从已保存的目录选择模型",
    inherit: "继承所选 Pi 配置",
    thinking: "思考强度",
    current: (value: string | null, source: string) => value === null ? `当前使用 ${source}` : `当前为 ${value}（来源：${source}）`,
    levels: { off: "关闭", minimal: "最少", low: "较少", medium: "中等", high: "较多", xhigh: "更多", max: "最多" },
    unknownSource: "来源未知",
    unknownExecutable: "Pi 可执行文件状态未知",
    sources: { configuration: "Pi 设置", host: "Chrona 宿主", profile: "Pi 配置目录", "pi-default": "Pi 默认设置", "host.agentDir": "Chrona 宿主", "env.PI_CODING_AGENT_DIR": "PI_CODING_AGENT_DIR", "default.HOME/.pi/agent": "服务用户的默认目录" },
    save: "保存 Pi 设置",
    clear: "恢复继承设置",
    saving: "正在保存 Pi 设置…",
    clearing: "正在恢复继承设置…",
    saved: "Pi 设置已保存。",
    cleared: "已恢复 Pi 的继承设置。",
    invalid: "Pi 设置无效。请检查目录、模型 ID 和思考强度。修改已保留。",
    invalidDirectory: "请填写已存在的规范绝对目录，且路径不能包含符号链接。",
    saveFailed: "暂时无法确认是否保存成功。修改已保留，请重试保存。",
    clearFailed: "暂时无法确认是否恢复成功。修改已保留，请重试恢复。",
    check: "重新检查 Pi 和模型",
    checking: "正在检查 Pi 和模型…",
    checkFailed: "无法检查 Pi 和模型。请重新检查。",
    checkHelp: "检查使用已保存的配置。要验证模型连接，请保存后在新建对话中发送一条消息。",
    missing: "尚未配置 Pi 可执行文件。请为 Chrona 服务配置 Pi 并重启 Chrona。",
    ready: "Pi 启动检查通过。",
    unavailable: "Pi 启动检查失败。请检查 Chrona 服务使用的 Pi 版本和配置。",
    directoryReady: "配置目录可用。",
    directoryUnavailable: "配置目录不可用。请在终端初始化 Pi，或在上方填写已有目录。",
    fallback: "尚未确认模型是否可用。列表中的模型来自已保存的配置。",
    noModels: "Pi 未报告可用模型。请在 Pi 中运行 /login 或按模型提供方的说明完成认证，再重新检查。",
    modelCount: (count: number) => `Pi 报告 ${count.toLocaleString("zh-CN")} 个可用模型。`,
    limitedModels: (count: number) => `显示 Pi 报告的 ${count.toLocaleString("zh-CN")} 个模型，可能还有其他可用模型。`,
    modelUnavailable: "当前模型不在 Pi 报告的可用列表中。请选择列表中的模型，或填写模型 ID。",
    ignoredFile: (name: string) => `无法安全读取 ${name}。请检查文件格式、大小和权限。`,
    badges: { ready: "正常", missing: "未配置", unavailable: "不可用", available: "可用", model: "模型", notice: "注意" },
  },
};
type Messages = (typeof messages)[keyof typeof messages];

function sourceLabel(text: Messages, source: keyof Messages["sources"]) {
  return Object.hasOwn(text.sources, source) ? text.sources[source] : text.unknownSource;
}

function report(event: string, error: unknown) {
  console.error(JSON.stringify({ component: "pi", event, error: String(error) }));
}

function Checks({ check, effective, blocked, refresh, text }: {
  check: Check;
  effective: ConfigurationView["effective"];
  blocked: boolean;
  refresh: () => void;
  text: Messages;
}) {
  const models = check.state === "ready" ? check.models : undefined;
  const executableLabels = { missing: text.missing, ready: text.ready, unavailable: text.unavailable };
  const available = models?.options.filter(option => option.value) ?? [];
  const currentModel = effective.model;
  const modelSummary = models?.catalog === "fallback" ? text.fallback : models?.limited ? text.limitedModels(available.length) :
    available.length === 0 ? text.noModels : text.modelCount(available.length);
  const warnings = [...new Set([...effective.warnings, ...(models?.warnings ?? [])])].flatMap(warning => {
    // The result rows already explain these two conditions.
    if (warning === "配置目录不可用；请明确选择当前服务用户可访问的规范绝对目录。" ||
        warning === "Pi 实时模型目录暂不可读，显示配置中声明的模型。") return [];
    const file = /^(settings\.json|models\.json) 无法安全读取；请检查文件格式、大小和权限。$/.exec(warning);
    return [file ? text.ignoredFile(file[1]!) : warning];
  });
  const missingCurrentModel = Boolean(models?.catalog === "live" && !models.limited && currentModel && !available.some(({ value }) =>
    value === currentModel || value.split("/").at(-1) === currentModel));

  return (
    <ui.SectionPanel
      title={text.checks}
      description={text.checkHelp}
      flush
      action={<ui.Button size="sm" variant="outline" onClick={refresh} disabled={blocked || check.state === "checking"}>{text.check}</ui.Button>}
    >
      <div role="status">
        {check.state === "checking" && <div className="ui-bounded-footer"><span>{text.checking}</span></div>}
        <ul className="ui-item-list">
          {models && <li><ui.ItemRow
            title={Object.hasOwn(executableLabels, models.executable) ? executableLabels[models.executable] : text.unknownExecutable}
            badge={<ui.Badge variant={models.executable === "ready" ? "success" : "warning"}>{text.badges[models.executable as keyof typeof text.badges] ?? models.executable}</ui.Badge>}
          /></li>}
          <li><ui.ItemRow
            title={effective.profileStatus === "available" ? text.directoryReady : text.directoryUnavailable}
            badge={<ui.Badge variant={effective.profileStatus === "available" ? "success" : "warning"}>{text.badges[effective.profileStatus as keyof typeof text.badges] ?? effective.profileStatus}</ui.Badge>}
          /></li>
          {models && <li><ui.ItemRow title={modelSummary} /></li>}
          {missingCurrentModel && <li><ui.ItemRow title={text.modelUnavailable} badge={<ui.Badge variant="warning">{text.badges.model}</ui.Badge>} /></li>}
          {warnings.map(warning => <li key={warning}><ui.ItemRow title={warning} badge={<ui.Badge variant="warning">{text.badges.notice}</ui.Badge>} /></li>)}
        </ul>
      </div>
      {check.state === "failed" && <div className="ui-bounded-footer"><span role="alert" className="error">{text.checkFailed}</span></div>}
    </ui.SectionPanel>
  );
}

export default ui.defineChronaPage(function PiSettings() {
  const host = ui.useModuleHost();
  const locale = ui.useLocale();
  const text = messages[locale === "zh-CN" ? "zh-CN" : "en"];
  const [policy, setPolicy] = React.useState<ConfigurationView>();
  const [draft, setDraft] = React.useState<Form>();
  const [readFailed, setReadFailed] = React.useState(false);
  const [readAttempt, setReadAttempt] = React.useState(0);
  const [check, setCheck] = React.useState<Check>({ state: "checking" });
  const [checkAttempt, setCheckAttempt] = React.useState(0);
  const [save, setSave] = React.useState<Save>("idle");
  const form = draft ?? policy?.form;
  const effective = policy?.effective;
  const saving = save === "saving" || save === "clearing";
  const dirty = draft && policy && (
    draft.profile !== policy.form.profile || draft.model !== policy.form.model || draft.thinking !== policy.form.thinking
  );

  React.useEffect(() => {
    let active = true;
    setReadFailed(false);
    void host.call<ConfigurationView>("configure", { view: true }).then(value => {
      if (!active) return;
      if (value.form) setPolicy(value);
      else setReadFailed(true);
    }).catch(error => {
      if (!active) return;
      report("settings_read_failed", error);
      setReadFailed(true);
    });
    return () => { active = false; };
  }, [host, readAttempt]);

  React.useEffect(() => {
    if (!policy) return;
    let active = true;
    setCheck({ state: "checking" });
    void host.call<Models>("models").then(models => {
      if (active) setCheck({ state: "ready", models });
    }).catch(error => {
      if (!active) return;
      report("models_read_failed", error);
      setCheck({ state: "failed" });
    });
    return () => { active = false; };
  }, [host, policy, checkAttempt]);

  ui.useUnsavedChanges(Boolean(dirty));

  if (!form || !effective) return readFailed ? (
    <ui.PageShell width="narrow">
      <ui.Alert>{text.loadFailed} <ui.Button size="xs" onClick={() => setReadAttempt(value => value + 1)}>{text.retryLoad}</ui.Button></ui.Alert>
    </ui.PageShell>
  ) : <ui.PageShell width="narrow"><ui.StatusBanner title={text.loading} /></ui.PageShell>;

  function change<K extends keyof Form>(key: K, value: Form[K]) {
    setDraft(current => ({ ...(current ?? policy!.form), [key]: value }));
    setSave("idle");
  }

  async function submit(clear = false) {
    if (saving) return;
    setSave(clear ? "clearing" : "saving");
    try {
      const saved = await host.call<ConfigurationView>("configure", clear ? { clear: true, view: true } : { form, view: true });
      setPolicy(saved);
      setDraft(undefined);
      setSave(clear ? "cleared" : "saved");
    } catch (error) {
      report("settings_save_failed", error);
      const message = error instanceof Error ? error.message : String(error);
      if (clear) setSave("clearFailed");
      else if (message.includes("配置目录必须是已存在的规范绝对目录")) setSave("invalidDirectory");
      else if (/Pi 设置无效|Invalid Pi settings or native request|Invalid Pi arguments/.test(message)) setSave("invalid");
      else setSave("saveFailed");
    }
  }

  const modelOptions = (check.state === "ready" ? check.models.options : []).filter(option => option.value);
  const options = [{ value: "", label: text.inherit }, ...modelOptions];
  if (form.model && !modelOptions.some(option => option.value === form.model)) {
    options.push({ value: form.model, label: form.model });
  }
  const saveError = save === "invalid" || save === "saveFailed" || save === "clearFailed";
  return (
    <ui.PageShell width="narrow">
      <ui.PageHeader level={2} title={text.execution} description={text.scope} />
      <ui.SectionPanel title={text.execution}>
        <form className="ui-stack" onSubmit={event => { event.preventDefault(); void submit(); }}>
          <ui.FieldGroup.Root className="ui-stack">
            <div className="ui-stack">
              <ui.Input
                label={text.profile} name="profile" value={form.profile} disabled={saving}
                aria-invalid={save === "invalidDirectory" || undefined}
                aria-describedby={`pi-profile-help pi-profile-current${save === "invalidDirectory" ? " pi-profile-error" : ""}`}
                onChange={event => change("profile", event.target.value)}
              />
              <p id="pi-profile-help" className="muted">{text.profileHelp}</p>
              {save === "invalidDirectory" && <p id="pi-profile-error" role="alert" className="error">{text.invalidDirectory}</p>}
              <p id="pi-profile-current" className="muted">{text.current(effective.profile, sourceLabel(text, effective.profileSource))}</p>
            </div>
            <div className="ui-stack">
              <ui.Input
                label={text.model} name="model" value={form.model} disabled={saving}
                aria-describedby="pi-model-current" onChange={event => change("model", event.target.value)}
              />
              <ui.Select
                label={text.listedModel} name="local-model" value={form.model} options={options}
                disabled={saving || check.state !== "ready"} onChange={value => change("model", value)}
              />
              <p id="pi-model-current" className="muted">{text.current(effective.model, sourceLabel(text, effective.modelSource))}</p>
            </div>
            <div className="ui-stack">
              <ui.Select
                label={text.thinking} name="thinking" value={form.thinking} disabled={saving}
                options={[{ value: "", label: text.inherit }, ...Object.entries(text.levels).map(([value, label]) => ({ value, label }))]}
                onChange={value => change("thinking", value as Form["thinking"])}
              />
              <p id="pi-thinking-current" className="muted">{text.current(effective.thinking ? text.levels[effective.thinking] : null, sourceLabel(text, effective.thinkingSource))}</p>
            </div>
            <div className="ui-sticky-form-bar">
              <div>
                {saveError && <p role="alert" className="error">{text[save]}</p>}
                <div role="status" className="muted">{save === "saving" || save === "clearing" || save === "saved" || save === "cleared" ? text[save] : null}</div>
              </div>
              <div className="row">
                <ui.Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => void submit(true)}>{text.clear}</ui.Button>
                <ui.Button type="submit" size="sm" variant="primary" disabled={saving}>{text.save}</ui.Button>
              </div>
            </div>
          </ui.FieldGroup.Root>
        </form>
      </ui.SectionPanel>
      <Checks check={check} effective={effective} blocked={saving} refresh={() => setCheckAttempt(value => value + 1)} text={text} />
    </ui.PageShell>
  );
});
