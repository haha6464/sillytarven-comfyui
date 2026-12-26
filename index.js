import { extension_settings, getContext } from "../../../extensions.js";
import { chat, eventSource, event_types, getRequestHeaders, saveChatConditional, saveSettingsDebounced } from "../../../../script.js";

const extensionName = "st-chatu8";
const clientId = "scene-draw-" + (crypto.randomUUID?.() || Math.random().toString(36).slice(2));
const logPrefix = "[本轮生图]";
let generationClickHandlerBound = false;

// Supplied Krea workflow, already in ComfyUI API format.
const defaultWorkflow = {
  "3": { "inputs": { "text": "<lora:LiRuinan_v2:1.00>, <lora:YangMaguo_v1_7500:1.00>, <lora:MouYunxuan_v1:1.00>, <lora:LanXidan_v1:1.00>, <lora:YinShiyou_v1_9500:1.00>, <lora:ZhouXinyi_v1:1.00>, <lora:breast_size_v2_krea2_loraholic:1.00>, <lora:penis_size_krea2_v2_loraholic:-1.00:-1.00>, <lora:zoom_krea2_loraholic:0.00>, <lora:size_diff_krea2_loraholic:0.00:0.00>, <lora:SNOFS_krea_v1_6:0.80>", "loras": { "__value__": [
    { "name": "LiRuinan_v2", "strength": "1.00", "active": true, "expanded": false, "clipStrength": "1.00", "selected": false, "locked": false },
    { "name": "YangMaguo_v1_7500", "strength": 1, "active": false, "expanded": false, "clipStrength": 1, "selected": false, "locked": false },
    { "name": "MouYunxuan_v1", "strength": 1, "active": false, "expanded": false, "clipStrength": 1, "selected": false, "locked": false },
    { "name": "LanXidan_v1", "strength": 1, "active": false, "expanded": false, "clipStrength": 1, "selected": false, "locked": false },
    { "name": "YinShiyou_v1_9500", "strength": 1, "active": false, "expanded": false, "clipStrength": 1, "selected": false, "locked": false },
    { "name": "ZhouXinyi_v1", "strength": 1, "active": false, "expanded": false, "clipStrength": 1, "selected": false, "locked": false },
    { "name": "ZengSiqi_v1", "strength": 1, "active": false, "expanded": false, "clipStrength": 1, "selected": false, "locked": false },
    { "name": "ZhangYihuai_v1", "strength": 1, "active": false, "expanded": false, "clipStrength": 1, "selected": false, "locked": false },
    { "name": "breast_size_v2_krea2_loraholic", "strength": "-1.00", "active": true, "expanded": false, "clipStrength": "-1.00", "selected": false, "locked": false },
    { "name": "penis_size_krea2_v2_loraholic", "strength": "-1.00", "active": true, "expanded": false, "clipStrength": "-1.00", "selected": false, "locked": false },
    { "name": "zoom_krea2_loraholic", "strength": "0.00", "active": true, "expanded": false, "clipStrength": "0.00", "selected": false, "locked": false },
    { "name": "size_diff_krea2_loraholic", "strength": "0.00", "active": true, "expanded": false, "clipStrength": "0.00", "selected": false, "locked": false },
    { "name": "SNOFS_krea_v1_6", "strength": 0.80, "active": true, "expanded": false, "clipStrength": 0.80, "selected": false, "locked": false }
  ] }, "model": ["10", 0], "clip": ["6", 0] }, "class_type": "Lora Loader (LoraManager)" },
  "5": { "inputs": { "text": "{{prompt}}", "clip": ["3", 1] }, "class_type": "CLIPTextEncode" },
  "6": { "inputs": { "clip_name": "{{clipName}}", "type": "krea2", "device": "default" }, "class_type": "CLIPLoader" },
  "7": { "inputs": { "vae_name": "{{vaeName}}" }, "class_type": "VAELoader" },
  "8": { "inputs": { "text": "{{negativePrompt}}", "clip": ["3", 1] }, "class_type": "CLIPTextEncode" },
  "9": { "inputs": { "seed": "{{seed}}" }, "class_type": "Seed (rgthree)" },
  "10": { "inputs": { "unet_name": "{{modelName}}", "weight_dtype": "default" }, "class_type": "UNETLoader" },
  "11": { "inputs": { "conditioning": ["5", 0] }, "class_type": "ConditioningZeroOut" },
  "12": { "inputs": { "samples": ["14", 0], "vae": ["7", 0] }, "class_type": "VAEDecode" },
  "13": { "inputs": { "width": "{{width}}", "height": "{{height}}", "batch_size": "{{batchSize}}" }, "class_type": "EmptyLatentImage" },
  "14": { "inputs": { "seed": ["9", 0], "steps": "{{steps}}", "cfg": "{{cfg}}", "sampler_name": "{{samplerName}}", "scheduler": "{{scheduler}}", "denoise": "{{denoise}}", "model": ["3", 0], "positive": ["5", 0], "negative": ["11", 0], "latent_image": ["13", 0] }, "class_type": "KSampler" },
  "15": { "inputs": { "filename_prefix": "Krea2", "images": ["12", 0] }, "class_type": "SaveImage" }
};

const defaults = {
  enabled: true, sidebarSide: "right", lastAspectRatio: "", comfyUrl: "http://127.0.0.1:8188", useComfyProxy: true,
  lastCharacterLora: "", lastPenisSizeLora: null, lastZoomLora: null, lastSizeDiffLora: null,
  workflow: JSON.stringify(defaultWorkflow, null, 2), positiveNodeId: "5", positiveInputName: "text",
  llmBaseUrl: "", llmApiKey: "", llmModel: "", llmUseProxy: true, llmTemperature: 0.3,
  modelName: "krea2_turbo_fp8_scaled.safetensors", clipName: "qwen3VLInstruct4bHeretic_int8Convrot.safetensors", vaeName: "qwen_image_vae.safetensors",
  negativePrompt: "马赛克, mosaic, censored, 模糊，低分辨率，低质量图像，扭曲的肢体，诡异的外观，丑陋，噪点，网格感，JPEG压缩条纹，异常的肢体，水印，乱码，意义不明的字符",
  width: 1024, height: 1024, batchSize: 1, seed: -1, steps: 8, cfg: 1, samplerName: "er_sde", scheduler: "simple", denoise: 1,
  summaryPrompt: "你是绘图提示词整理助手。只根据下面这一条 AI 回复提炼画面场景，保留人物、动作、服饰、环境、镜头和光线；输出适合 ComfyUI 的简洁正向提示词。不要解释、不要加引号、不要虚构未出现的细节。\n\nAI 本轮回复：\n{{message}}"
};

function settings() {
  extension_settings[extensionName] ||= {};
  Object.entries(defaults).forEach(([key, value]) => extension_settings[extensionName][key] ??= value);
  return extension_settings[extensionName];
}
function save() { saveSettingsDebounced(); }
function headers() { return getRequestHeaders(); }
function notify(kind, message) {
  if (window.toastr?.[kind]) window.toastr[kind](message, "本轮生图");
  else console[kind === "error" ? "error" : "log"]("[本轮生图] " + message);
}
function debug(event, detail = {}) {
  console.info(logPrefix + " " + event, detail);
}
function cleanText(value) {
  return String(value || "").replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/<thinking>[\s\S]*?<\/thinking>/gi, "").replace(/<\/??image[^>]*>/gi, "").trim();
}
const imageAspectRatios = {
  "9:16": { width: 900, height: 1600 },
  "3:4": { width: 1050, height: 1400 },
  "16:9": { width: 1600, height: 900 },
  "4:3": { width: 1400, height: 1050 },
  "1:1": { width: 1200, height: 1200 }
};
function imageSizeForRatio(ratio) {
  return Object.hasOwn(imageAspectRatios, ratio) ? { ...imageAspectRatios[ratio] } : null;
}
const characterLoras = [
  { label: "李蕊男", name: "LiRuinan_v2", colors: ["鲜红色", "正红色"] },
  { label: "杨玛果", name: "YangMaguo_v1_7500", colors: ["黄色"] },
  { label: "牟纭萱", name: "MouYunxuan_v1", colors: ["牛油果绿色"] },
  { label: "兰茜丹", name: "LanXidan_v1", colors: ["浅蓝色"] },
  { label: "尹施又", name: "YinShiyou_v1_9500", colors: ["蓝紫色"] },
  { label: "周心怡", name: "ZhouXinyi_v1", colors: ["粉色"] },
  { label: "曾思齐", name: "ZengSiqi_v1", colors: ["藏青色"] },
  { label: "张艺怀", name: "ZhangYihuai_v1", colors: ["棕色"] }
];
const addedCharacterLoras = ["ZengSiqi_v1", "ZhangYihuai_v1"];
const zoomLoraName = "zoom_krea2_loraholic";
const penisSizeLoraName = "penis_size_krea2_v2_loraholic";
const sizeDiffLoraName = "size_diff_krea2_loraholic";
function loraName(name) {
  return String(name || "").split(/[\\/]/).pop().replace(/\.(safetensors|ckpt|pt)$/i, "");
}
function zoomLoraValue(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(-12, Math.min(0, Math.round(number * 2) / 2)) : null;
}
function penisSizeLoraValue(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(-8, Math.min(5, Math.round(number * 2) / 2)) : null;
}
function sizeDiffLoraValue(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(-5, Math.min(5, Math.round(number * 2) / 2)) : null;
}
function loraManagerInputs(workflow) {
  return Object.values(workflow).filter(node => node?.class_type === "Lora Loader (LoraManager)" && Array.isArray(node.inputs?.loras?.__value__)).map(node => node.inputs);
}
function characterLoraName(name) {
  const normalized = loraName(name);
  return /^LiRuinan_v\d+(?:[._-][a-z0-9]+)*$/i.test(normalized) ? 'LiRuinan' : normalized;
}
function workflowCharacterLoras(entries) {
  const known = entry => characterLoras.some(item => characterLoraName(item.name) === characterLoraName(entry.name));
  const hasCharacters = entries.some(known);
  return characterLoras.flatMap(character => {
    const matching = entries.filter(entry => characterLoraName(entry.name) === characterLoraName(character.name));
    // If several versions exist, follow the active one, otherwise the first workflow entry.
    const entry = matching.find(item => item.active) || matching[0];
    if (entry) return [{ ...character, name: loraName(entry.name) }];
    return hasCharacters && addedCharacterLoras.includes(character.name) ? [character] : [];
  });
}
function parseWorkflow(text) {
  try { return JSON.parse(text); } catch (originalError) {
    // Workflow editors may insert literal line breaks inside a JSON string.
    let quoted = false, escaped = false, repaired = "";
    for (const char of String(text)) {
      if (quoted && !escaped && char.charCodeAt(0) < 32) {
        repaired += JSON.stringify(char).slice(1, -1);
      } else {
        repaired += char;
        if (quoted && escaped) escaped = false;
        else if (quoted && char === "\\") escaped = true;
        else if (char === '"') quoted = !quoted;
      }
    }
    if (repaired === text) throw originalError;
    return JSON.parse(repaired);
  }
}
function loraControlState() {
  const conf = settings();
  let entries = [];
  try { entries = loraManagerInputs(parseWorkflow(conf.workflow)).flatMap(inputs => inputs.loras.__value__); } catch { /* Workflow validation happens at submission. */ }
  const characters = workflowCharacterLoras(entries);
  const activeCharacter = entries.find(entry => entry.active && characters.some(character => character.name === loraName(entry.name)));
  const character = characters.find(item => characterLoraName(item.name) === characterLoraName(conf.lastCharacterLora))?.name || loraName(activeCharacter?.name) || characters[0]?.name || null;
  const zoom = entries.find(entry => loraName(entry.name) === zoomLoraName);
  const penisSize = entries.find(entry => loraName(entry.name) === penisSizeLoraName);
  const sizeDiff = entries.find(entry => loraName(entry.name) === sizeDiffLoraName);
  return { characters, character, zoomSupported: Boolean(zoom), zoom: zoomLoraValue(conf.lastZoomLora) ?? zoomLoraValue(zoom?.strength) ?? 0,
    penisSizeSupported: Boolean(penisSize), penisSize: penisSizeLoraValue(conf.lastPenisSizeLora) ?? penisSizeLoraValue(penisSize?.strength) ?? -1,
    sizeDiffSupported: Boolean(sizeDiff), sizeDiff: sizeDiffLoraValue(conf.lastSizeDiffLora) ?? sizeDiffLoraValue(sizeDiff?.strength) ?? 0 };
}
function applyLoraControls(workflow, controls) {
  if (!controls || (!controls.character && controls.zoom == null && controls.penisSize == null && controls.sizeDiff == null)) return;
  const inputsList = loraManagerInputs(workflow);
  const availableCharacters = workflowCharacterLoras(inputsList.flatMap(inputs => inputs.loras.__value__));
  const selectedCharacter = availableCharacters.find(item => characterLoraName(item.name) === characterLoraName(controls.character));
  const character = selectedCharacter?.name || loraName(controls.character) || null;
  if (addedCharacterLoras.includes(character) && !inputsList.some(inputs => inputs.loras.__value__.some(entry => loraName(entry.name) === character))) {
    const target = inputsList.find(inputs => inputs.loras.__value__.some(entry => characterLoras.some(item => characterLoraName(item.name) === characterLoraName(entry.name))));
    if (target) target.loras.__value__.push({ name: character, strength: 1, active: false, expanded: false, clipStrength: 1, selected: false, locked: false });
  }
  const zoom = zoomLoraValue(controls.zoom);
  const penisSize = penisSizeLoraValue(controls.penisSize);
  const sizeDiff = sizeDiffLoraValue(controls.sizeDiff);
  if (character && (!selectedCharacter || !inputsList.some(inputs => inputs.loras.__value__.some(entry => loraName(entry.name) === character)))) throw new Error("工作流中找不到所选角色 LoRA。");
  if (controls.zoom !== null && controls.zoom !== undefined && (zoom === null || !inputsList.some(inputs => inputs.loras.__value__.some(entry => loraName(entry.name) === zoomLoraName)))) throw new Error("工作流中找不到 zoom LoRA 或参数无效。");
  if (controls.penisSize != null && (penisSize === null || !inputsList.some(inputs => inputs.loras.__value__.some(entry => loraName(entry.name) === penisSizeLoraName)))) throw new Error("工作流中找不到 penis_size LoRA 或参数无效。");
  if (controls.sizeDiff != null && (sizeDiff === null || !inputsList.some(inputs => inputs.loras.__value__.some(entry => loraName(entry.name) === sizeDiffLoraName)))) throw new Error("工作流中找不到 size_diff LoRA 或参数无效。");
  const strengthControls = [[zoomLoraName, zoom], [penisSizeLoraName, penisSize], [sizeDiffLoraName, sizeDiff]].filter(([, value]) => value !== null);
  for (const inputs of inputsList) {
    const entries = inputs.loras.__value__;
    for (const entry of entries) {
      const name = loraName(entry.name);
      if (character && characterLoras.some(item => characterLoraName(item.name) === characterLoraName(name))) entry.active = name === character;
      const strengthControl = strengthControls.find(([target]) => name === target);
      if (strengthControl) {
        entry.active = true;
        entry.strength = strengthControl[1];
        entry.clipStrength = strengthControl[1];
      }
    }
    // Keep the textual representation in sync, without touching unrelated LoRA tags.
    if (typeof inputs.text !== "string") continue;
    let text = inputs.text.replace(/<lora:([^:>]+):[^>]*>/g, (tag, name) => (character && characterLoras.some(item => characterLoraName(item.name) === characterLoraName(name))) || strengthControls.some(([target]) => loraName(name) === target) ? "" : tag);
    text = text.replace(/(?:,\s*){2,}/g, ", ").replace(/^\s*,\s*|\s*,\s*$/g, "").trim();
    const selected = entries.find(entry => loraName(entry.name) === character);
    const zoomEntry = entries.find(entry => loraName(entry.name) === zoomLoraName);
    const penisSizeEntry = entries.find(entry => loraName(entry.name) === penisSizeLoraName);
    const sizeDiffEntry = entries.find(entry => loraName(entry.name) === sizeDiffLoraName);
    const tags = [text];
    if (selected) tags.push("<lora:" + selected.name + ":" + selected.strength + ":" + (selected.clipStrength ?? selected.strength) + ">");
    if (penisSize !== null && penisSizeEntry) tags.push("<lora:" + penisSizeEntry.name + ":" + penisSize.toFixed(2) + ":" + penisSize.toFixed(2) + ">");
    if (zoom !== null && zoomEntry) tags.push("<lora:" + zoomEntry.name + ":" + zoom.toFixed(2) + ">");
    if (sizeDiff !== null && sizeDiffEntry) tags.push("<lora:" + sizeDiffEntry.name + ":" + sizeDiff.toFixed(2) + ":" + sizeDiff.toFixed(2) + ">");
    inputs.text = tags.filter(Boolean).join(", ");
  }
}
function workflowVariables(prompt, imageSize) {
  const conf = settings();
  // Resolve once per workflow, within both rgthree's range and JS safe integers.
  const seed = Number(conf.seed) === -1 ? Math.floor(Math.random() * 2 ** 50) : conf.seed;
  return {
    prompt,
    modelName: conf.modelName,
    clipName: conf.clipName,
    vaeName: conf.vaeName,
    negativePrompt: conf.negativePrompt,
    width: imageSize?.width ?? conf.width,
    height: imageSize?.height ?? conf.height,
    batchSize: conf.batchSize,
    seed,
    steps: conf.steps,
    cfg: conf.cfg,
    samplerName: conf.samplerName,
    scheduler: conf.scheduler,
    denoise: conf.denoise
  };
}
function replacePlaceholders(value, values) {
  if (Array.isArray(value)) return value.map((item) => replacePlaceholders(item, values));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replacePlaceholders(item, values)]));
  if (typeof value !== "string") return value;
  const exact = value.match(/^\{\{([a-zA-Z0-9_]+)\}\}$/);
  if (exact && exact[1] in values) return values[exact[1]];
  return value.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, key) => key in values ? String(values[key]) : match);
}

async function summarizeTurn(text) {
  const conf = settings();
  if (!conf.llmBaseUrl || !conf.llmApiKey || !conf.llmModel) throw new Error("请先填写 LLM Base URL、API Key 和模型名称。");
  debug("开始请求 LLM 场景总结", { baseUrl: conf.llmBaseUrl, model: conf.llmModel, viaProxy: conf.llmUseProxy, reasoningEnabled: false, messageLength: text.length });
  const prompt = conf.summaryPrompt.includes("{{message}}") ? conf.summaryPrompt.replaceAll("{{message}}", text) : conf.summaryPrompt + "\n\nAI 本轮回复：\n" + text;
  const completion = { model: conf.llmModel, messages: [{ role: "user", content: prompt }], temperature: Number(conf.llmTemperature), stream: false, enable_thinking: false };
  let url, requestHeaders, body;
  if (conf.llmUseProxy) {
    url = "/api/backends/chat-completions/generate";
    requestHeaders = headers();
    body = { chat_completion_source: "custom", custom_url: conf.llmBaseUrl.replace(/\/$/, ""), custom_include_headers: 'Authorization: "Bearer ' + conf.llmApiKey + '"', ...completion };
  } else {
    url = conf.llmBaseUrl.replace(/\/$/, "") + "/chat/completions";
    requestHeaders = { "Content-Type": "application/json", "Authorization": "Bearer " + conf.llmApiKey };
    body = completion;
  }
  const response = await fetch(url, { method: "POST", headers: requestHeaders, body: JSON.stringify(body) });
  debug("LLM 场景总结响应", { status: response.status, ok: response.ok });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) throw new Error(data.error?.message || data.message || "LLM 请求失败（" + response.status + "）");
  const result = cleanText(data.choices?.[0]?.message?.content);
  if (!result) throw new Error("LLM 没有返回可用的场景提示词。");
  debug("LLM 场景总结完成", { promptLength: result.length });
  return result;
}

async function fetchLlmModels() {
  const conf = settings();
  if (!conf.llmBaseUrl || !conf.llmApiKey) throw new Error("请先填写 LLM Base URL 和 API Key。");
  let response;
  if (conf.llmUseProxy) {
    response = await fetch("/api/backends/chat-completions/status", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        chat_completion_source: "custom",
        custom_url: conf.llmBaseUrl.replace(/\/$/, ""),
        custom_include_headers: 'Authorization: "Bearer ' + conf.llmApiKey + '"'
      })
    });
  } else {
    response = await fetch(conf.llmBaseUrl.replace(/\/$/, "") + "/models", {
      headers: { "Authorization": "Bearer " + conf.llmApiKey }
    });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) throw new Error(data.error?.message || data.message || "LLM 连接失败（" + response.status + "）");
  const models = (data.data || data.models || []).map((model) => typeof model === "string" ? model : model.id).filter(Boolean).sort();
  if (!models.length) throw new Error("连接成功，但接口没有返回模型列表。");
  return models;
}

async function testComfyConnection() {
  const conf = settings();
  if (!conf.comfyUrl) throw new Error("请先填写 ComfyUI 地址。");
  let response;
  if (conf.useComfyProxy) {
    response = await fetch("/api/sd/comfy/models", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ url: conf.comfyUrl.replace(/\/$/, "") })
    });
  } else {
    response = await fetch(conf.comfyUrl.replace(/\/$/, "") + "/object_info");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) throw new Error(data.error?.message || data.message || "ComfyUI 连接失败（" + response.status + "）");
  return data;
}

function workflowWithPrompt(prompt, imageSize, loraControls) {
  const conf = settings();
  let workflow;
  try { workflow = parseWorkflow(conf.workflow); } catch (error) { throw new Error("工作流 JSON 无效：" + error.message); }
  const node = workflow[conf.positiveNodeId];
  if (!node?.inputs || !(conf.positiveInputName in node.inputs)) throw new Error("找不到正向提示词位置：节点 " + conf.positiveNodeId + " 的 " + conf.positiveInputName + "。");
  node.inputs[conf.positiveInputName] = prompt;
  workflow = replacePlaceholders(workflow, workflowVariables(prompt, imageSize));
  applyLoraControls(workflow, loraControls);
  if (imageSize) {
    // Support older imported workflows with literal sizes, without replacing linked inputs.
    for (const { inputs } of Object.values(workflow)) {
      if (typeof inputs?.width === "number" && typeof inputs?.height === "number") {
        inputs.width = imageSize.width;
        inputs.height = imageSize.height;
      }
    }
  }
  return workflow;
}
function outputImage(record) {
  for (const output of Object.values(record.outputs || {})) {
    const file = output.images?.find((item) => item.type === "output") || output.images?.[0];
    if (file) return file;
  }
  return null;
}
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
async function persistImage(imageDataUrl) {
  if (!imageDataUrl.startsWith("data:")) return imageDataUrl;
  const matched = imageDataUrl.match(/^data:image\/([a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
  if (!matched) throw new Error("生成图片的格式无效，无法保存到酒馆。");
  const [, format, image] = matched;
  debug("正在上传生成图片到酒馆", { format, base64Length: image.length });
  const response = await fetch("/api/images/upload", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ image, format, ch_name: "scene-draw", filename: "scene-draw-" + Date.now() + "-" + Math.random().toString(36).slice(2) })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.path) throw new Error(data.error?.message || data.message || "酒馆未能保存生成图片（" + response.status + "）。");
  debug("生成图片已保存到酒馆", { path: data.path });
  return data.path;
}

function comfyProgressUrl(requestClientId) {
  const conf = settings();
  const url = new URL(conf.comfyUrl);
  const isLoopback = hostname => ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  // A proxy's loopback address belongs to the Tavern server, not the phone.
  if (conf.useComfyProxy && isLoopback(url.hostname) && !isLoopback(window.location.hostname)) url.hostname = window.location.hostname;
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = url.pathname.replace(/\/$/, "") + "/ws";
  url.search = "";
  url.hash = "";
  url.searchParams.set("clientId", requestClientId);
  return url.href;
}
function watchComfyProgress(workflow, requestClientId, onProgress) {
  let socket, connectTimeout, stopped = false, promptId, currentNode, lastProgress = "";
  const samplerNodes = new Set(Object.entries(workflow).filter(([, node]) => /sampler/i.test(node.class_type)).map(([id]) => id));
  const report = progress => {
    const key = progress ? progress.value + "/" + progress.max : "";
    if (key === lastProgress) return;
    lastProgress = key;
    onProgress?.("generating", "正在生成图片", progress);
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(connectTimeout);
    if (socket) {
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
      socket.close();
    }
    report();
  };
  try {
    socket = new WebSocket(comfyProgressUrl(requestClientId));
    connectTimeout = setTimeout(stop, 5000);
    socket.onopen = () => clearTimeout(connectTimeout);
    socket.onerror = () => {
      debug("ComfyUI 实时进度连接不可用，生图继续");
      stop();
    };
    socket.onclose = stop;
    socket.onmessage = event => {
      if (stopped || typeof event.data !== "string") return;
      let packet;
      try { packet = JSON.parse(event.data); } catch { return; }
      const data = packet?.data;
      if (!data || typeof data !== "object") return;
      if (promptId && data.prompt_id && data.prompt_id !== promptId) return;
      if (["execution_start", "executing", "progress"].includes(packet.type) && data.prompt_id) promptId ||= data.prompt_id;
      if (packet.type === "executing") {
        currentNode = data.node;
        report();
        if (currentNode === null) stop();
      } else if (packet.type === "progress") {
        const node = data.node ?? currentNode;
        if (samplerNodes.size && !samplerNodes.has(String(node))) return;
        const { value, max } = data;
        if (!Number.isInteger(value) || !Number.isInteger(max) || max <= 0 || value < 0 || value > max) return;
        report({ value, max });
      } else if (["execution_success", "execution_error", "execution_interrupted"].includes(packet.type)) stop();
    };
  } catch (error) {
    debug("ComfyUI 实时进度不可用，生图继续", { reason: error.message });
    stop();
  }
  return stop;
}
async function cancelImageGeneration(mesId) {
  const message = chat[Number(mesId)];
  const job = message && imageGenerations.get(message);
  if (!job?.clientId || job.finished || job.cancelling) return;
  job.cancelling = true;
  renderSidebar();
  const lookupDeadline = Date.now() + 5000;
  try {
    while (!job.finished) {
      const response = await fetch(job.controlBase + "/queue", { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error("无法连接 ComfyUI 中断接口（" + response.status + "）。");
      const queue = await response.json();
      if (job.finished) return;
      const owns = item => item[3]?.client_id === job.clientId;
      const running = queue.queue_running?.find(owns);
      if (running) {
        // Keep the Tavern proxy request alive: disconnecting it can cause a global interrupt.
        job.interruptPromise = (async () => {
          const result = await fetch(job.controlBase + "/api/jobs/" + encodeURIComponent(running[1]) + "/cancel", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(5000)
          });
          if (result.status === 404 || result.status === 405) throw new Error("ComfyUI 不支持按任务中断，请更新 ComfyUI。");
          if (!result.ok) throw new Error("中断请求失败（" + result.status + "）。");
          const data = await result.json();
          job.cancelled = data.cancelled === true;
          debug("ComfyUI 中断响应", { promptId: running[1], cancelled: job.cancelled });
        })();
        await job.interruptPromise;
        return;
      }
      const pending = queue.queue_pending?.some(owns);
      // Dequeuing would leave Tavern's history-polling proxy waiting forever.
      // Instead, interrupt this job as soon as it starts, without touching jobs ahead of it.
      if (!pending && Date.now() >= lookupDeadline) return;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  } catch (error) {
    console.warn(logPrefix + " 中断图片生成失败", error);
    if (!job.finished) notify("error", error.message || String(error));
  } finally {
    if (!job.cancelled) job.cancelling = false;
    renderSidebar();
  }
}
async function generateDirect(workflow, onProgress, requestClientId = clientId) {
  const base = settings().comfyUrl.replace(/\/$/, "");
  debug("直连提交 ComfyUI 工作流", { url: base, nodeCount: Object.keys(workflow).length });
  const response = await fetch(base + "/prompt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_id: requestClientId, prompt: workflow }) });
  const queued = await response.json().catch(() => ({}));
  if (!response.ok || !queued.prompt_id) throw new Error(queued.error?.message || "ComfyUI 提交失败（" + response.status + "）");
  debug("ComfyUI 已接收工作流", { promptId: queued.prompt_id });
  onProgress?.("generating", "ComfyUI 已接收任务，正在生成图片");
  const deadline = Date.now() + 600000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const history = await fetch(base + "/history/" + encodeURIComponent(queued.prompt_id)).then((r) => r.json()).catch(() => ({}));
    const record = history[queued.prompt_id];
    if (!record) continue;
    if (record.status?.status_str === "error") throw new Error(record.status?.exception_message || "ComfyUI 工作流执行失败。");
    const file = outputImage(record);
    if (!file) continue;
    debug("ComfyUI 生成完成，正在下载图片", { filename: file.filename, subfolder: file.subfolder || "" });
    const params = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder || "", type: file.type || "output" });
    const imageResponse = await fetch(base + "/view?" + params);
    if (!imageResponse.ok) throw new Error("ComfyUI 已完成，但无法下载图片。");
    return blobToDataUrl(await imageResponse.blob());
  }
  throw new Error("等待 ComfyUI 图片超时（10 分钟）。");
}
async function generateProxy(workflow, onProgress, requestClientId = clientId) {
  onProgress?.("generating", "任务已交给酒馆代理，正在等待 ComfyUI 完成");
  debug("通过酒馆代理提交 ComfyUI 工作流", { url: settings().comfyUrl, nodeCount: Object.keys(workflow).length });
  const response = await fetch("/api/sd/comfy/generate", { method: "POST", headers: headers(), body: JSON.stringify({ url: settings().comfyUrl, prompt: JSON.stringify({ client_id: requestClientId, prompt: workflow }) }) });
  debug("酒馆代理 ComfyUI 响应", { status: response.status, ok: response.ok });
  const raw = await response.text();
  if (!response.ok) throw new Error(raw || "ComfyUI 代理请求失败（" + response.status + "）");
  let data;
  try { data = JSON.parse(raw); } catch { data = { data: raw, format: "png" }; }
  if (!data.data) throw new Error(data.error?.message || "酒馆代理没有返回图片数据。");
  return "data:image/" + (data.format || "png") + ";base64," + data.data;
}
async function generateImage(prompt, onProgress, imageSize, loraControls, job) {
  if (!settings().comfyUrl) throw new Error("请先填写 ComfyUI 地址。");
  debug("开始 ComfyUI 生图", { viaProxy: settings().useComfyProxy, promptLength: prompt.length });
  onProgress?.("submitting", "正在整理工作流并提交给 ComfyUI");
  const workflow = workflowWithPrompt(prompt, imageSize, loraControls);
  const requestClientId = clientId + "-" + Math.random().toString(36).slice(2);
  if (job) {
    job.clientId = requestClientId;
    const controlUrl = new URL(comfyProgressUrl(requestClientId));
    controlUrl.protocol = controlUrl.protocol === "wss:" ? "https:" : "http:";
    controlUrl.pathname = controlUrl.pathname.replace(/\/ws$/, "");
    controlUrl.search = "";
    job.controlBase = controlUrl.href.replace(/\/$/, "");
    renderSidebar();
  }
  const stopProgress = watchComfyProgress(workflow, requestClientId, onProgress);
  try {
    return await (settings().useComfyProxy ? generateProxy(workflow, onProgress, requestClientId) : generateDirect(workflow, onProgress, requestClientId));
  } finally {
    if (job) job.finished = true;
    stopProgress();
  }
}

const workflowSteps = [
  ["summarizing", "总结"],
  ["completed", "完成"]
];
let activeMessageId = null;
let sidebarTrackingBound = false;
const runningGenerations = new Set();
const imageGenerations = new WeakMap();

function isAiMessage(mesId) {
  const message = chat[Number(mesId)];
  return Boolean(message && !message.is_user && !message.is_system);
}
function workflowWidget(mesId, state) {
  const summaryReady = Boolean(chat[Number(mesId)]?.extra?.sceneDrawPrompt) && state.step !== "summarizing";
  const workflow = document.createElement("div");
  workflow.className = "scene-draw-workflow scene-draw-workflow--sidebar scene-draw-workflow--" + state.step;
  const track = document.createElement("div");
  track.className = "scene-draw-workflow-track";
  workflowSteps.forEach(([key, text], index) => {
    const canShowSummary = key === "summarizing" && summaryReady;
    const item = document.createElement(canShowSummary ? "button" : "div");
    item.className = "scene-draw-workflow-step";
    if (canShowSummary) {
      item.type = "button";
      item.classList.add("scene-draw-workflow-summary");
      item.dataset.sceneDrawMesid = String(mesId);
      item.setAttribute("aria-label", "编辑总结场景");
    }
    if (key === "summarizing") {
      if (state.step === "summarizing") item.classList.add("active");
      else if (summaryReady) item.classList.add("done");
    } else if (state.step === "failed") item.classList.add("failed");
    else if (state.step === "completed") item.classList.add("done");
    else if (summaryReady && state.step !== "cancelled") item.classList.add("active");
    const marker = document.createElement("span");
    marker.className = "scene-draw-workflow-marker";
    marker.textContent = item.classList.contains("done") ? "✓" : String(index + 1);
    const label = document.createElement("span");
    label.textContent = text;
    item.append(marker, label);
    track.append(item);
  });
  workflow.append(track);
  return workflow;
}
function ensureSidebar() {
  let sidebar = document.querySelector("#scene-draw-sidebar");
  if (sidebar) {
    sidebar.dataset.side = settings().sidebarSide === "left" ? "left" : "right";
    return sidebar;
  }
  sidebar = document.createElement("aside");
  sidebar.id = "scene-draw-sidebar";
  sidebar.className = "scene-draw-sidebar";
  sidebar.dataset.side = settings().sidebarSide === "left" ? "left" : "right";
  sidebar.hidden = true;
  sidebar.setAttribute("aria-label", "本轮生图工具栏");
  document.body.append(sidebar);
  return sidebar;
}
function sidebarPresentation(message, isBusy) {
  const step = message.extra?.sceneDrawState?.step;
  if (isBusy) {
    const stage = step === "summarizing" ? "正在总结场景" : step === "submitting" ? "正在提交工作流" : step === "completed" ? "正在保存聊天" : "正在生成图片";
    const progress = step === "generating" ? message.extra?.sceneDrawState?.progress : null;
    return { state: "busy", name: progress ? stage + " " + progress.value + "/" + progress.max + " 步" : stage, badge: "", progress };
  }
  if (step === "reviewing" && message.extra?.sceneDrawPrompt) return { state: "review", name: "确认场景总结", badge: "✎" };
  if (step === "completed") return { state: "completed", name: "重新生成图片", badge: "✓" };
  if (step === "failed") return { state: "failed", name: "重试生成图片", badge: "!" };
  return { state: "idle", name: "生成图片", badge: "" };
}
function sidebarGenerateControl(mesId, message, isBusy) {
  const presentation = sidebarPresentation(message, isBusy);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "scene-draw-sidebar-generate";
  button.dataset.sceneDrawMesid = String(mesId);
  button.dataset.state = presentation.state;
  button.disabled = isBusy;
  button.setAttribute("aria-label", presentation.name);
  button.setAttribute("aria-busy", String(isBusy));
  button.innerHTML = '<svg class="scene-draw-generate-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><circle cx="8" cy="10" r="1"/><path d="m4 18 5-5 4 4 3-3 4 4M17 2v6M14 5h6"/></svg>';
  if (presentation.progress) {
    button.innerHTML = "";
    const progress = document.createElement("span");
    progress.className = "scene-draw-generate-progress";
    progress.textContent = presentation.progress.value + "/" + presentation.progress.max;
    progress.dataset.compact = String(progress.textContent.length > 5);
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-label", "采样步数");
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuenow", String(presentation.progress.value));
    progress.setAttribute("aria-valuemax", String(presentation.progress.max));
    button.append(progress);
  } else if (isBusy || presentation.badge) {
    const badge = document.createElement("span");
    badge.className = "scene-draw-generate-badge";
    badge.setAttribute("aria-hidden", "true");
    if (isBusy) badge.innerHTML = "<span></span><span></span><span></span>";
    else badge.textContent = presentation.badge;
    button.append(badge);
  }
  return button;
}
function sidebarStopControl(mesId, job) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "scene-draw-sidebar-stop";
  button.dataset.sceneDrawMesid = String(mesId);
  button.disabled = !job.clientId || Boolean(job.cancelling);
  button.setAttribute("aria-label", job.cancelling ? "正在中断本次生图" : "中断本次生图");
  button.setAttribute("aria-busy", String(Boolean(job.cancelling)));
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/></svg>';
  return button;
}
function renderSidebar() {
  const sidebar = ensureSidebar();
  const message = activeMessageId === null ? null : chat[Number(activeMessageId)];
  if (!message || message.is_user || message.is_system) {
    sidebar.hidden = true;
    sidebar.replaceChildren();
    return;
  }
  sidebar.hidden = false;
  const isBusy = runningGenerations.has(String(activeMessageId));
  const button = sidebarGenerateControl(activeMessageId, message, isBusy);
  sidebar.replaceChildren(button);
  const job = imageGenerations.get(message);
  if (isBusy && job && !job.finished) sidebar.append(sidebarStopControl(activeMessageId, job));
  if (message.extra?.sceneDrawState) sidebar.append(workflowWidget(activeMessageId, message.extra.sceneDrawState));
}
function updateActiveMessage() {
  const targetY = window.innerHeight * .5;
  const visible = [...document.querySelectorAll(".mes[mesid]")].map((mes) => ({ mes, rect: mes.getBoundingClientRect() }))
    .filter(({ rect }) => rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight);
  const centered = visible.filter(({ rect }) => rect.top <= targetY && rect.bottom >= targetY);
  const candidate = (centered.length ? centered : visible).sort((a, b) => Math.abs((a.rect.top + a.rect.bottom) / 2 - targetY) - Math.abs((b.rect.top + b.rect.bottom) / 2 - targetY))[0];
  const mesId = candidate?.mes.getAttribute("mesid");
  const nextId = mesId !== null && mesId !== undefined && isAiMessage(mesId) ? mesId : null;
  if (activeMessageId === nextId) return;
  activeMessageId = nextId;
  renderSidebar();
}
function bindSidebarTracking() {
  if (sidebarTrackingBound) return;
  sidebarTrackingBound = true;
  document.addEventListener("scroll", updateActiveMessage, true);
  window.addEventListener("resize", updateActiveMessage);
}
function renderWorkflowState() {
  renderSidebar();
}
function setWorkflowState(mesId, message, step, detail, progress) {
  message.extra ||= {};
  message.extra.sceneDrawState = { step, detail };
  if (progress) message.extra.sceneDrawState.progress = progress;
  debug("状态更新", { mesId: Number(mesId), step, detail });
  renderWorkflowState();
}
function recoverStaleGenerationLocks() {
  let recovered = 0;
  chat.forEach((message) => {
    if (!message?.extra?.sceneDrawBusy) return;
    delete message.extra.sceneDrawBusy;
    if (["summarizing", "submitting", "generating"].includes(message.extra.sceneDrawState?.step)) {
      message.extra.sceneDrawState = { step: "failed", detail: "页面已重启，上次生成已中断；请重新生成。" };
    }
    recovered += 1;
  });
  if (!recovered) return;
  debug("已清理页面重启后遗留的生图锁", { count: recovered });
  saveChatConditional().catch((error) => console.warn(logPrefix + " 清理遗留生图锁时保存聊天失败", error));
}
function recoverAfterChatLoad() {
  setTimeout(() => {
    recoverStaleGenerationLocks();
    decorateMessages();
    updateActiveMessage();
  }, 0);
}
function galleryImages(message) {
  const extra = message?.extra;
  if (Array.isArray(extra?.sceneDrawImages)) return extra.sceneDrawImages;
  return extra?.sceneDrawImage ? [{ url: extra.sceneDrawImage, prompt: extra.sceneDrawPrompt || "" }] : [];
}
let galleryImageObserver;
let galleryImageRoot;
const deferredGalleryImages = new Map();
const activeGalleryLoads = new WeakMap();
function clearDeferredGallery(result) {
  const pending = deferredGalleryImages.get(result);
  galleryImageObserver?.unobserve(pending?.target || result);
  deferredGalleryImages.delete(result);
}
function loadGalleryImages(result, entry) {
  clearDeferredGallery(result);
  if (result.isConnected === false || chat[Number(result.dataset.sceneDrawMesid)] !== entry.message) return;
  const { image, url } = entry;
  // Hidden images otherwise stay low priority behind unrelated pending API requests.
  image.fetchPriority = 'high';
  activeGalleryLoads.get(result)?.cleanup?.();
  activeGalleryLoads.set(result, entry);
  const reveal = () => {
    if (activeGalleryLoads.get(result) !== entry) return;
    entry.cleanup();
    activeGalleryLoads.delete(result);
    if (result.isConnected === false || image.isConnected === false) return;
    image.hidden = false;
    result.classList.remove('scene-draw-result--deferred');
    result.style.aspectRatio = '';
  };
  entry.cleanup = () => {
    image.removeEventListener('load', reveal);
    image.removeEventListener('error', reveal);
  };
  image.addEventListener('load', reveal, { once: true });
  image.addEventListener('error', reveal, { once: true });
  if (image.getAttribute('src') === url && image.complete && image.naturalWidth > 0) reveal();
  else image.src = url;
}
function deferGalleryImages(result, message, image, url) {
  const pending = deferredGalleryImages.get(result);
  const active = activeGalleryLoads.get(result);
  if ((pending?.image === image && pending.url === url) || (active?.image === image && active.url === url)) return;
  // A beautifier may replace just the img while keeping its surrounding gallery.
  if (active) { active.cleanup?.(); activeGalleryLoads.delete(result); }
  if (image.hidden) {
    result.classList.add('scene-draw-result--deferred');
    if (!result.style.aspectRatio) {
      const size = imageSizeForRatio(message.extra?.sceneDrawAspectRatio || message.extra?.sceneDrawConfig?.aspectRatio);
      result.style.aspectRatio = image.naturalWidth && image.naturalHeight ? image.naturalWidth + '/' + image.naturalHeight : size ? size.width + '/' + size.height : '1/1';
    }
  }
  const entry = { message, image, url, target: result.closest?.('.mes[mesid]') || result };
  if (typeof IntersectionObserver === 'undefined' || (image.getAttribute('src') === url && image.complete && image.naturalWidth > 0)) { loadGalleryImages(result, entry); return; }
  deferredGalleryImages.set(result, entry);
  // The chat clips its contents. A viewport margin cannot extend that inner clip.
  const root = result.closest?.('#chat') || null;
  if (!galleryImageObserver || galleryImageRoot !== root) {
    galleryImageObserver?.disconnect();
    galleryImageRoot = root;
    galleryImageObserver = new IntersectionObserver(entries => {
      for (const item of entries) {
        const result = item.target.matches?.('.mes[mesid]') ? item.target.querySelector('.scene-draw-result') : item.target;
        const pending = deferredGalleryImages.get(result);
        if (!pending) continue;
        if (item.target.isConnected === false) clearDeferredGallery(result);
        else if (item.isIntersecting) loadGalleryImages(result, pending);
      }
    }, { root, rootMargin: '600px 0px', threshold: 0 });
    for (const pending of deferredGalleryImages.values()) galleryImageObserver.observe(pending.target);
  } else galleryImageObserver.observe(entry.target);
}
function appendGalleryImage(message, url, prompt, config) {
  const image = { url, prompt };
  if (config) image.config = JSON.parse(JSON.stringify(config));
  const images = [...galleryImages(message), image];
  message.extra ||= {};
  message.extra.sceneDrawImages = images;
  message.extra.sceneDrawImageIndex = images.length - 1;
  message.extra.sceneDrawImage = url;
}
const galleryDeletions = new WeakSet();
async function imageFileService(action, paths = []) {
  const response = await fetch('/api/plugins/scene-draw-files/' + action, {
    method: 'POST', headers: headers(), body: JSON.stringify({ paths })
  });
  if (!response.ok) throw new Error(response.status === 404 ? '请先安装并启用图片清理服务端模块。' : '图片文件检查失败（' + response.status + '）。');
  return response.json();
}
async function cleanupDeletedImages() {
  try { await imageFileService('cleanup'); }
  catch (error) { console.warn(logPrefix + ' 图片清理未完成', error); }
}
async function changeGallery(mesId, action, expectedUrl) {
  const message = chat[Number(mesId)];
  if (!message || galleryDeletions.has(message)) return;
  if (action === 'delete') {
    galleryDeletions.add(message);
    try { await imageFileService('track'); }
    catch (error) { galleryDeletions.delete(message); notify('error', error.message); return; }
    if (chat[Number(mesId)] !== message) { galleryDeletions.delete(message); return; }
  }
  const images = [...galleryImages(message)];
  if (!images.length) { galleryDeletions.delete(message); return; }
  let index = Math.max(0, Math.min(images.length - 1, message.extra.sceneDrawImageIndex || 0));
  if (images[index].url !== expectedUrl) { galleryDeletions.delete(message); return; }
  const removed = images[index];
  const removedIndex = index;
  if (action === "delete") {
    images.splice(index, 1);
    index = Math.min(index, Math.max(0, images.length - 1));
    galleryDeletions.add(message);
  } else index = (index + (action === "next" ? 1 : -1) + images.length) % images.length;
  message.extra.sceneDrawImages = images;
  message.extra.sceneDrawImageIndex = index;
  if (images.length) message.extra.sceneDrawImage = images[index].url;
  else delete message.extra.sceneDrawImage;
  renderImage(mesId);
  try {
    await saveChatConditional();
    if (action === 'delete') {
      try {
        const cleanup = await imageFileService('cleanup', [removed.url]);
        const removedPath = decodeURIComponent(removed.url.replace(/^https?:\/\/[^/]+/, '').replace(/^\//, ''));
        if (cleanup.retained?.includes(removedPath)) notify('info', '图片仍被其他聊天引用，已保留文件。');
      } catch (error) { notify('error', '图集已更新，但图片文件未删除：' + error.message); }
    }
  } catch (error) {
    if (action === "delete") {
      const current = [...galleryImages(message)];
      const selected = current[message.extra.sceneDrawImageIndex || 0];
      current.splice(Math.min(removedIndex, current.length), 0, removed);
      message.extra.sceneDrawImages = current;
      message.extra.sceneDrawImageIndex = selected ? current.indexOf(selected) : removedIndex;
      message.extra.sceneDrawImage = current[message.extra.sceneDrawImageIndex].url;
      if (chat[Number(mesId)] === message) renderImage(mesId);
    }
    notify("error", "保存图集失败：" + (error.message || String(error)));
  } finally { galleryDeletions.delete(message); }
}
function renderImage(mesId, imageUrl, prompt, messageElement) {
  const mes = messageElement || document.querySelector('.mes[mesid="' + CSS.escape(String(mesId)) + '"]');
  if (!mes) return;
  const previous = mes.querySelector(".scene-draw-result");
  if (previous) { clearDeferredGallery(previous); previous.remove(); }
  const message = chat[Number(mesId)];
  const images = galleryImages(message);
  if (!images.length) return;
  const index = Math.max(0, Math.min(images.length - 1, message.extra.sceneDrawImageIndex || 0));
  imageUrl = images[index].url;
  prompt = images[index].prompt;
  const result = document.createElement("div");
  result.className = "scene-draw-result";
  result.classList.add('scene-draw-result--deferred');
  const size = imageSizeForRatio(message.extra?.sceneDrawAspectRatio || message.extra?.sceneDrawConfig?.aspectRatio);
  result.style.aspectRatio = size ? size.width + '/' + size.height : '1/1';
  result.dataset.sceneDrawMesid = String(mesId);
  const control = (action, label, glyph) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "scene-draw-gallery-control scene-draw-gallery-" + action;
    button.dataset.galleryAction = action;
    button.dataset.galleryUrl = imageUrl;
    button.setAttribute("aria-label", label);
    button.textContent = glyph;
    if (action === "delete") button.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6"/></svg>';
    result.append(button);
  };
  if (images.length > 1) {
    control("previous", "上一张图片", "‹");
    control("next", "下一张图片", "›");
  }
  const counter = document.createElement("span");
  counter.className = "scene-draw-gallery-counter";
  counter.textContent = (index + 1) + "/" + images.length;
  counter.setAttribute("aria-live", "polite");
  result.append(counter);
  control("delete", "从图集中删除当前图片", "");
  const download = document.createElement("a");
  download.className = "scene-draw-result-download";
  download.href = imageUrl;
  download.download = "scene-draw-" + mesId + "-" + (index + 1) + ".png";
  download.title = "下载图片";
  download.setAttribute("aria-label", "下载图片");
  download.innerHTML = '<i class="fa-solid fa-download"></i>';
  const image = document.createElement("img");
  image.className = "scene-draw-result-image";
  image.hidden = true;
  image.decoding = 'async';
  image.dataset.sceneDrawSource = imageUrl;
  image.alt = prompt; image.title = "点击全屏查看图片";
  result.append(download, image);
  const text = mes.querySelector(".mes_text");
  if (text) text.after(result); else mes.append(result);
  deferGalleryImages(result, message, image, imageUrl);
}
async function generateFromSummary(mesId, message, prompt, aspectRatio, loraControls) {
  const generationKey = String(mesId);
  if (!settings().enabled || runningGenerations.has(generationKey)) return;
  if (chat[Number(mesId)] !== message) {
    notify("error", "聊天已切换，请返回原聊天后重试。");
    return;
  }
  const imageSize = imageSizeForRatio(aspectRatio);
  if (!imageSize) {
    notify("error", "请选择图片比例。");
    return;
  }
  const imageConfig = { ...imageSize, aspectRatio, loraControls: { ...loraControls } };
  runningGenerations.add(generationKey);
  const job = {};
  imageGenerations.set(message, job);
  try {
    message.extra ||= {};
    message.extra.sceneDrawImages ||= galleryImages(message);
    message.extra.sceneDrawPrompt = prompt;
    message.extra.sceneDrawAspectRatio = aspectRatio;
    if (loraControls) message.extra.sceneDrawLoraControls = { ...imageConfig.loraControls };
    message.extra.sceneDrawConfig = { prompt, aspectRatio, loraControls: { ...imageConfig.loraControls } };
    setWorkflowState(mesId, message, "submitting", "已确认场景总结，正在提交工作流");
    await saveChatConditional();
    const image = await generateImage(prompt, (step, detail, progress) => setWorkflowState(mesId, message, step, detail, progress), imageSize, imageConfig.loraControls, job);
    if (job.interruptPromise) await job.interruptPromise.catch(() => {});
    if (job.cancelled) throw new Error("本次生图已中断。");
    imageGenerations.delete(message);
    setWorkflowState(mesId, message, "generating", "图片已生成，正在保存到酒馆");
    const savedImage = await persistImage(image);
    appendGalleryImage(message, savedImage, prompt, imageConfig);
    renderImage(mesId, savedImage, prompt);
    setWorkflowState(mesId, message, "completed", "图片生成完成，可在下方查看");
    await saveChatConditional();
    notify("success", "图片已生成。");
    imageFileService('track').catch(error => debug('图片文件清理服务不可用', { reason: error.message }));
  } catch (error) {
    if (job.interruptPromise) await job.interruptPromise.catch(() => {});
    if (job.cancelled) setWorkflowState(mesId, message, "cancelled", "本次生图已中断。");
    else {
      console.error(logPrefix + " 生成图片失败", error);
      setWorkflowState(mesId, message, "failed", error.message || String(error));
    }
    try { await saveChatConditional(); } catch (saveError) { console.warn(logPrefix + " 保存失败状态时出错", saveError); }
    notify(job.cancelled ? "info" : "error", job.cancelled ? "本次生图已中断。" : error.message || String(error));
  } finally {
    job.finished = true;
    imageGenerations.delete(message);
    runningGenerations.delete(generationKey);
    renderSidebar();
  }
}
async function runForMessage(mesId, button) {
  const generationKey = String(mesId);
  const initialMessage = chat[Number(mesId)];
  if (!settings().enabled || runningGenerations.has(generationKey) || !initialMessage) return;
  if (initialMessage.extra?.sceneDrawState?.step === "reviewing" && initialMessage.extra.sceneDrawPrompt) {
    showSummaryModal(mesId);
    return;
  }
  runningGenerations.add(generationKey);
  let reviewReady = false;
  button.disabled = true;
  try {
    const message = chat[Number(mesId)];
    if (!message || message.is_user || message.is_system) throw new Error("请在一条 AI 回复上点击生成图片。");
    message.extra ||= {};
    renderSidebar();
    const text = cleanText(message.mes);
    if (!text) throw new Error("这条 AI 回复没有可用于总结的文本。");
    debug("点击生成图片", { mesId: Number(mesId), messageLength: text.length });
    setWorkflowState(mesId, message, "summarizing", "正在使用 LLM 总结本轮 AI 回复");
    const prompt = await summarizeTurn(text);
    if (chat[Number(mesId)] !== message) return;
    message.extra.sceneDrawPrompt = prompt;
    setWorkflowState(mesId, message, "reviewing", "请检查或编辑总结，然后确认生图");
    await saveChatConditional();
    reviewReady = true;
  } catch (error) {
    console.error(logPrefix + " 生成图片失败", error);
    if (chat[Number(mesId)] === initialMessage) {
      setWorkflowState(mesId, initialMessage, "failed", error.message || String(error));
      try { await saveChatConditional(); } catch (saveError) { console.warn(logPrefix + " 保存失败状态时出错", saveError); }
    }
    notify("error", error.message || String(error));
  } finally {
    button.disabled = false;
    runningGenerations.delete(generationKey);
    renderSidebar();
  }
  if (reviewReady && chat[Number(mesId)] === initialMessage) showSummaryModal(mesId);
}
function decorateMessage(mes) {
  const mesId = mes.getAttribute("mesid");
  if (mesId === null) return;
  const message = chat[Number(mesId)];
  if (!message || message.is_user || message.is_system) return;
  mes.querySelectorAll(".scene-draw-button, .scene-draw-workflow").forEach((element) => element.remove());
  if (galleryImages(message).length) {
    const existing = mes.querySelector('.scene-draw-result');
    if (!existing) renderImage(mesId, null, null, mes);
    else {
      const image = existing.querySelector('.scene-draw-result-image');
      if (image?.dataset.sceneDrawSource && (image.hidden || existing.classList.contains('scene-draw-result--deferred'))) deferGalleryImages(existing, message, image, image.dataset.sceneDrawSource);
    }
  }
}
function decorateMessages() {
  for (const result of deferredGalleryImages.keys()) if (result.isConnected === false) {
    clearDeferredGallery(result);
  }
  const messages = document.querySelectorAll(".mes[mesid]");
  messages.forEach(decorateMessage);
  // Warm one recent image on entry, including when the latest reply has no gallery.
  for (let i = messages.length - 1; i >= 0; i--) {
    const result = messages[i].querySelector('.scene-draw-result');
    if (!result) continue;
    const pending = deferredGalleryImages.get(result);
    if (pending) loadGalleryImages(result, pending);
    break;
  }
}
function observeGalleryChanges() {
  const pending = new Set();
  let frame;
  const observer = new MutationObserver(records => {
    for (const record of records) {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      const message = target?.closest('.mes[mesid]');
      if (message) pending.add(message);
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches('.mes[mesid]')) pending.add(node);
        node.querySelectorAll('.mes[mesid]').forEach(mes => pending.add(mes));
      }
    }
    if (!pending.size || frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      for (const result of deferredGalleryImages.keys()) if (!result.isConnected) {
        clearDeferredGallery(result);
      }
      const messages = [...pending];
      pending.clear();
      for (const mes of messages) if (mes.isConnected) decorateMessage(mes);
    });
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return observer;
}
function showSummaryModal(mesId) {
  const message = chat[Number(mesId)];
  const savedConfig = message?.extra?.sceneDrawConfig;
  const summary = savedConfig?.prompt ?? message?.extra?.sceneDrawPrompt;
  if (!summary) return;
  document.querySelector(".scene-draw-summary-modal")?.remove();
  const modal = document.createElement("div");
  modal.className = "scene-draw-summary-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "场景总结内容");
  const panel = document.createElement("section");
  panel.className = "scene-draw-summary-modal-panel";
  const title = document.createElement("h3");
  title.textContent = "LLM 场景总结";
  const content = document.createElement("textarea");
  content.className = "scene-draw-summary-modal-content";
  content.value = summary;
  content.rows = 10;
  content.setAttribute("aria-label", "编辑场景总结提示词");
  const actions = document.createElement("div");
  actions.className = "scene-draw-summary-modal-actions";
  const confirm = document.createElement("button");
  confirm.type = "button";
  confirm.className = "menu_button scene-draw-summary-modal-confirm";
  confirm.textContent = "提交";
  const saveButton = document.createElement("button");
  saveButton.type = "button";
  saveButton.className = "menu_button scene-draw-summary-modal-save";
  saveButton.textContent = "保存";
  const rememberedRatio = savedConfig?.aspectRatio ?? settings().lastAspectRatio;
  let selectedRatio = imageSizeForRatio(rememberedRatio) ? rememberedRatio : null;
  confirm.disabled = !selectedRatio;
  saveButton.disabled = !selectedRatio;
  const ratios = document.createElement("div");
  ratios.className = "scene-draw-aspect-ratios";
  ratios.setAttribute("role", "radiogroup");
  ratios.setAttribute("aria-label", "图片比例（必选）");
  ratios.setAttribute("aria-required", "true");
  const loraState = loraControlState();
  if (savedConfig?.loraControls) {
    const saved = savedConfig.loraControls;
    const savedCharacter = characterLoraName(saved.character);
    const workflowCharacter = loraState.characters.find(item => characterLoraName(item.name) === savedCharacter);
    if (workflowCharacter) loraState.character = workflowCharacter.name;
    loraState.penisSize = penisSizeLoraValue(saved.penisSize) ?? loraState.penisSize;
    loraState.zoom = zoomLoraValue(saved.zoom) ?? loraState.zoom;
    loraState.sizeDiff = sizeDiffLoraValue(saved.sizeDiff) ?? loraState.sizeDiff;
  }
  const loraControls = { character: loraState.character, penisSize: loraState.penisSizeSupported ? loraState.penisSize : null, zoom: loraState.zoomSupported ? loraState.zoom : null, sizeDiff: loraState.sizeDiffSupported ? loraState.sizeDiff : null };
  const sliders = document.createElement("div");
  sliders.className = "scene-draw-lora-sliders";
  const addSlider = (name, min, max, step, value, disabled, onInput, displayValue) => {
    const field = document.createElement("label");
    field.className = "scene-draw-lora-slider";
    const output = document.createElement("span");
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = String(min); slider.max = String(max); slider.step = String(step); slider.value = String(value);
    slider.disabled = disabled;
    slider.setAttribute("aria-label", name);
    const update = () => {
      output.textContent = displayValue(Number(slider.value));
      slider.setAttribute("aria-valuetext", output.textContent);
    };
    slider.addEventListener("input", () => { onInput(Number(slider.value)); update(); });
    update();
    field.append(output, slider);
    sliders.append(field);
  };
  addSlider("角色 LoRA", 0, Math.max(1, loraState.characters.length - 1), 1, Math.max(0, loraState.characters.findIndex(item => item.name === loraState.character)), loraState.characters.length < 2, index => {
    const character = loraState.characters[index];
    if (!character) return;
    const previousCharacter = loraState.characters.find(item => item.name === loraControls.character);
    if (previousCharacter && previousCharacter.name !== character.name) {
      content.value = content.value.replaceAll(previousCharacter.label, character.label);
      for (const color of previousCharacter.colors) {
        content.value = content.value.replaceAll(color, character.colors[0]);
      }
    }
    loraControls.character = character.name;
    settings().lastCharacterLora = character.name;
    save();
  }, index => loraState.characters[index]?.label || "角色");
  addSlider("penis_size LoRA", -8, 5, .5, loraState.penisSize, !loraState.penisSizeSupported, value => {
    if (!loraState.penisSizeSupported) return;
    loraControls.penisSize = penisSizeLoraValue(value);
    settings().lastPenisSizeLora = loraControls.penisSize;
    save();
  }, value => "penis_size " + value.toFixed(1));
  addSlider("zoom LoRA", 0, 12, .5, -loraState.zoom, !loraState.zoomSupported, value => {
    if (!loraState.zoomSupported) return;
    loraControls.zoom = value === 0 ? 0 : zoomLoraValue(-value);
    settings().lastZoomLora = loraControls.zoom;
    save();
  }, value => "zoom " + (-value).toFixed(1));
  addSlider("size_diff LoRA", -5, 5, .5, loraState.sizeDiff, !loraState.sizeDiffSupported, value => {
    if (!loraState.sizeDiffSupported) return;
    loraControls.sizeDiff = sizeDiffLoraValue(value);
    settings().lastSizeDiffLora = loraControls.sizeDiff;
    save();
  }, value => "size_diff " + value.toFixed(1));
  let firstRadio;
  let selectedRadio;
  [["竖版", "9:16", "3:4"], ["横版", "16:9", "4:3"], ["", "1:1"]].forEach(([heading, ...options]) => {
    const row = document.createElement("div");
    row.className = "scene-draw-aspect-row";
    const label = document.createElement("span");
    label.className = "scene-draw-aspect-heading";
    label.textContent = heading;
    row.append(label);
    options.forEach((ratio) => {
      const option = document.createElement("label");
      option.className = "scene-draw-aspect-option";
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "scene-draw-aspect-ratio";
      radio.value = ratio;
      radio.required = true;
      radio.checked = selectedRatio === ratio;
      if (radio.checked) selectedRadio = radio;
      firstRadio ||= radio;
      radio.addEventListener("change", () => {
        if (!radio.checked) return;
        selectedRatio = radio.value;
        confirm.disabled = !imageSizeForRatio(selectedRatio);
        saveButton.disabled = confirm.disabled;
        if (!confirm.disabled) {
          settings().lastAspectRatio = selectedRatio;
          save();
        }
      });
      const text = document.createElement("span");
      text.textContent = ratio;
      option.append(radio, text);
      row.append(option);
    });
    ratios.append(row);
  });
  const readConfig = () => {
    if (!imageSizeForRatio(selectedRatio)) {
      firstRadio.focus();
      return null;
    }
    const editedPrompt = content.value.trim();
    if (!editedPrompt) {
      notify("error", "场景总结不能为空。");
      content.focus();
      return null;
    }
    if (chat[Number(mesId)] !== message) {
      notify("error", "聊天已切换，请返回原聊天后重试。");
      modal.remove();
      return null;
    }
    return { prompt: editedPrompt, aspectRatio: selectedRatio, loraControls: { ...loraControls } };
  };
  let saving = false;
  const persistConfig = async config => {
    saving = true;
    confirm.disabled = saveButton.disabled = true;
    message.extra ||= {};
    const previousConfig = message.extra.sceneDrawConfig;
    const previousPrompt = message.extra.sceneDrawPrompt;
    message.extra.sceneDrawConfig = config;
    message.extra.sceneDrawPrompt = config.prompt;
    try {
      const context = getContext();
      const groupChat = Boolean(context.groupId);
      const avatar = context.characters[context.characterId]?.avatar;
      if (!context.chatId || (!groupChat && !avatar)) throw new Error('找不到当前聊天存档。');
      await saveChatConditional();
      // Tavern can swallow save errors, so verify the persisted snapshot before generating.
      const response = await fetch(groupChat ? '/api/chats/group/get' : '/api/chats/get', {
        method: 'POST', headers: headers(),
        body: JSON.stringify(groupChat ? { id: context.chatId } : { file_name: context.chatId, avatar_url: avatar })
      });
      if (!response.ok) throw new Error('无法确认聊天配置已保存（' + response.status + '）。');
      const storedChat = await response.json();
      if (JSON.stringify(storedChat[Number(mesId) + 1]?.extra?.sceneDrawConfig) !== JSON.stringify(config)) throw new Error('聊天存档中的生图配置尚未保存，请重试。');
      return true;
    } catch (error) {
      if (message.extra.sceneDrawConfig === config) {
        if (previousConfig === undefined) delete message.extra.sceneDrawConfig;
        else message.extra.sceneDrawConfig = previousConfig;
        message.extra.sceneDrawPrompt = previousPrompt;
      }
      notify("error", "保存生图配置失败：" + (error.message || String(error)));
      return false;
    } finally {
      saving = false;
      confirm.disabled = saveButton.disabled = !imageSizeForRatio(selectedRatio);
    }
  };
  confirm.addEventListener("click", async () => {
    if (saving) return;
    const config = readConfig();
    if (!config || !await persistConfig(config)) return;
    if (chat[Number(mesId)] !== message) {
      notify("error", "聊天已切换，配置已保存，未开始生图。");
      return;
    }
    modal.remove();
    generateFromSummary(mesId, message, config.prompt, config.aspectRatio, config.loraControls);
  });
  saveButton.addEventListener("click", async () => {
    if (saving) return;
    const config = readConfig();
    if (config && await persistConfig(config)) notify("success", "本条消息的生图配置已保存。");
  });
  const submitControls = document.createElement("div");
  submitControls.className = "scene-draw-summary-submit-controls";
  const buttons = document.createElement("div");
  buttons.className = "scene-draw-summary-buttons";
  buttons.append(confirm, saveButton);
  submitControls.append(buttons, sliders);
  actions.append(ratios, submitControls);
  panel.append(title, content, actions);
  modal.append(panel);
  modal.addEventListener("click", (event) => {
    if (event.target === modal) modal.remove();
  });
  document.body.append(modal);
  (selectedRadio || firstRadio).focus();
}
function showImageViewer(imageUrl, prompt) {
  document.querySelector(".scene-draw-image-viewer")?.remove();
  const viewer = document.createElement("dialog");
  viewer.className = "scene-draw-image-viewer";
  viewer.setAttribute("aria-modal", "true");
  viewer.setAttribute("aria-label", "全屏查看图片");
  const image = document.createElement("img");
  image.src = imageUrl;
  image.alt = prompt || "生成图片";
  image.title = "滚轮或双指缩放，点击页面任意位置关闭";
  viewer.append(image);
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let pinchDistance = 0;
  let panStart = null;
  let suppressCloseUntil = 0;
  const applyTransform = () => {
    image.style.setProperty("--scene-draw-preview-scale", String(scale));
    image.style.setProperty("--scene-draw-preview-offset-x", offsetX + "px");
    image.style.setProperty("--scene-draw-preview-offset-y", offsetY + "px");
  };
  const setScale = (nextScale) => {
    scale = Math.min(5, Math.max(1, nextScale));
    if (scale === 1) { offsetX = 0; offsetY = 0; }
    applyTransform();
  };
  const touchDistance = (first, second) => Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
  viewer.addEventListener("wheel", (event) => {
    event.preventDefault();
    suppressCloseUntil = Date.now() + 250;
    setScale(scale * (event.deltaY < 0 ? 1.15 : 1 / 1.15));
  }, { passive: false });
  viewer.addEventListener("touchstart", (event) => {
    if (event.touches.length === 2) {
      pinchDistance = touchDistance(event.touches[0], event.touches[1]);
      panStart = null;
    } else if (event.touches.length === 1 && scale > 1) {
      const touch = event.touches[0];
      panStart = { x: touch.clientX, y: touch.clientY, offsetX, offsetY };
    }
  }, { passive: false });
  viewer.addEventListener("touchmove", (event) => {
    if (event.touches.length === 2 && pinchDistance) {
      event.preventDefault();
      const nextDistance = touchDistance(event.touches[0], event.touches[1]);
      if (nextDistance > 0) setScale(scale * (nextDistance / pinchDistance));
      pinchDistance = nextDistance;
      suppressCloseUntil = Date.now() + 350;
      return;
    }
    if (event.touches.length === 1 && panStart) {
      event.preventDefault();
      const touch = event.touches[0];
      offsetX = panStart.offsetX + touch.clientX - panStart.x;
      offsetY = panStart.offsetY + touch.clientY - panStart.y;
      applyTransform();
      suppressCloseUntil = Date.now() + 350;
    }
  }, { passive: false });
  viewer.addEventListener("touchend", (event) => {
    pinchDistance = 0;
    if (event.touches.length === 1 && scale > 1) {
      const touch = event.touches[0];
      panStart = { x: touch.clientX, y: touch.clientY, offsetX, offsetY };
    } else panStart = null;
  });
  viewer.addEventListener("touchcancel", () => { pinchDistance = 0; panStart = null; });
  viewer.addEventListener("click", () => {
    if (Date.now() >= suppressCloseUntil) viewer.close();
  });
  viewer.addEventListener("close", () => viewer.remove(), { once: true });
  document.body.append(viewer);
  viewer.showModal();
}
function bindGenerationClickHandler() {
  if (generationClickHandlerBound) return;
  generationClickHandlerBound = true;
  // Some character-card beautifiers clone or replace message nodes. Event
  // delegation keeps copied image buttons functional after that transformation.
  document.addEventListener("click", (event) => {
    const galleryButton = event.target instanceof Element ? event.target.closest("[data-gallery-action]") : null;
    if (galleryButton?.closest(".scene-draw-result")) {
      event.preventDefault();
      event.stopPropagation();
      void changeGallery(galleryButton.closest(".scene-draw-result").dataset.sceneDrawMesid, galleryButton.dataset.galleryAction, galleryButton.dataset.galleryUrl);
      return;
    }
    const image = event.target instanceof Element ? event.target.closest(".scene-draw-result-image") : null;
    if (image) {
      event.preventDefault();
      event.stopPropagation();
      showImageViewer(image.currentSrc || image.src, image.alt);
      return;
    }
    const stopButton = event.target instanceof Element ? event.target.closest(".scene-draw-sidebar-stop") : null;
    if (stopButton) {
      event.preventDefault();
      event.stopPropagation();
      if (!stopButton.disabled) void cancelImageGeneration(stopButton.dataset.sceneDrawMesid);
      return;
    }
    const summaryButton = event.target instanceof Element ? event.target.closest(".scene-draw-workflow-summary") : null;
    if (summaryButton) {
      event.preventDefault();
      event.stopPropagation();
      showSummaryModal(summaryButton.dataset.sceneDrawMesid);
      return;
    }
    const target = event.target instanceof Element ? event.target.closest(".scene-draw-sidebar-generate, .scene-draw-button") : null;
    const mes = target?.closest(".mes[mesid]");
    const mesId = target?.dataset.sceneDrawMesid || mes?.getAttribute("mesid");
    if (!target || mesId === null || mesId === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    runForMessage(mesId, target);
  }, true);
  debug("已启用委托点击监听", { reason: "兼容消息美化脚本" });
}

function settingField(label, input) {
  const row = document.createElement("label");
  row.className = "scene-draw-field";
  const title = document.createElement("span");
  title.textContent = label;
  row.append(title, input);
  return row;
}
function inputFor(key, type = "text") {
  const input = document.createElement("input");
  input.type = type; input.value = settings()[key];
  input.addEventListener("input", () => { settings()[key] = type === "number" ? Number(input.value) : input.value; save(); });
  return input;
}
function actionField(label, input, button) {
  const group = document.createElement("div");
  group.className = "scene-draw-input-action";
  group.append(input, button);
  return settingField(label, group);
}
function statusLine() {
  const line = document.createElement("div");
  line.className = "scene-draw-connection-status";
  line.textContent = "尚未测试";
  return line;
}
function setStatus(line, success, message) {
  line.classList.toggle("success", success);
  line.classList.toggle("error", !success);
  line.textContent = message;
}
function modelSelect() {
  const select = document.createElement("select");
  const saved = settings().llmModel;
  select.add(new Option(saved || "请先测试连接并获取模型", saved || ""));
  select.addEventListener("change", () => { settings().llmModel = select.value; save(); });
  return select;
}
function addHeading(text) {
  const heading = document.createElement("h4");
  heading.className = "scene-draw-heading";
  heading.textContent = text;
  return heading;
}
function addChatExportSettings(content) {
  content.append(addHeading('聊天导出'));
  const selection = document.createElement('input');
  selection.type = 'text';
  selection.placeholder = '留空全部，例如 1 或 1,3';
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'menu_button'; button.textContent = '导出当前聊天 ZIP';
  const status = statusLine();
  status.textContent = '保留全部消息，图片按序号筛选。';
  let controller;
  button.addEventListener('click', async () => {
    if (controller) { controller.abort(); return; }
    try {
      const context = getContext();
      if (!context.chatId || !chat.length) throw new Error('请先打开一个聊天。');
      controller = new AbortController();
      selection.disabled = true; button.textContent = '取消导出';
      setStatus(status, true, '正在准备导出…');
      const messages = JSON.parse(JSON.stringify(chat));
      const chatInfo = JSON.parse(JSON.stringify({ chatId: context.chatId, userName: context.name1, characterName: context.name2, metadata: context.chatMetadata }));
      const { parseImageSelection, buildChatArchive, downloadArchive } = await import('./chat-export.js');
      if (controller.signal.aborted) throw new DOMException('导出已取消。', 'AbortError');
      const indices = parseImageSelection(selection.value);
      const result = await buildChatArchive({
        messages, chatInfo, selection: indices, signal: controller.signal,
        onProgress: ({ completed, total }) => setStatus(status, true, '正在打包图片 ' + completed + '/' + total)
      });
      if (controller.signal.aborted) { setStatus(status, true, '导出已取消。'); return; }
      if (indices && result.imageCount === 0) {
        setStatus(status, false, '当前聊天没有所选序号的图片。');
        return;
      }
      downloadArchive(result.blob, chatInfo.chatId + (indices ? '-图片' + indices.join(',') : '-全部图片'));
      setStatus(status, true, '已导出 ' + messages.length + ' 条消息、' + result.imageCount + ' 张图片。');
      notify('success', '聊天 ZIP 已导出。');
    } catch (error) {
      if (controller?.signal.aborted || error.name === 'AbortError') setStatus(status, true, '导出已取消。');
      else { setStatus(status, false, error.message); notify('error', error.message); }
    } finally {
      controller = null; selection.disabled = false; button.textContent = '导出当前聊天 ZIP';
    }
  });
  content.append(settingField('图片序号（对每条 AI 消息生效）', selection), button, status);
}
function addSettings() {
  if (document.querySelector("#scene-draw-settings")) return;
  const panel = document.createElement("details");
  panel.id = "scene-draw-settings"; panel.className = "inline-drawer";
  panel.innerHTML = '<summary><i class="fa-solid fa-image"></i> 本轮生图设置</summary><p>点击每条 AI 回复上的“生成图片”后，只会将该条回复交给 LLM 总结并生成。</p>';
  const content = document.createElement("div");
  content.className = "scene-draw-settings-content";
  content.append(addHeading("LLM 连接"));
  const llmUrl = inputFor("llmBaseUrl");
  const llmTest = document.createElement("button");
  llmTest.type = "button"; llmTest.className = "menu_button"; llmTest.textContent = "测试并获取模型";
  const llmStatus = statusLine();
  const models = modelSelect();
  llmTest.addEventListener("click", async () => {
    llmTest.disabled = true; setStatus(llmStatus, true, "正在连接 LLM 并获取模型列表…");
    try {
      const list = await fetchLlmModels();
      const selected = settings().llmModel;
      models.replaceChildren(...list.map((name) => new Option(name, name, name === selected, name === selected)));
      settings().llmModel = models.value || list[0];
      save();
      setStatus(llmStatus, true, "LLM 连接成功，已获取 " + list.length + " 个模型。");
      notify("success", "LLM 连接成功，已加载模型列表。");
    } catch (error) {
      setStatus(llmStatus, false, "LLM 连接失败：" + error.message);
      notify("error", "LLM 连接失败：" + error.message);
    } finally { llmTest.disabled = false; }
  });
  content.append(actionField("LLM Base URL（含 /v1）", llmUrl, llmTest), settingField("LLM API Key", inputFor("llmApiKey", "password")), settingField("LLM 模型", models), llmStatus, settingField("Temperature", inputFor("llmTemperature", "number")));
  content.append(addHeading("ComfyUI 连接"));
  const comfyUrl = inputFor("comfyUrl");
  const comfyTest = document.createElement("button");
  comfyTest.type = "button"; comfyTest.className = "menu_button"; comfyTest.textContent = "测试连接";
  const comfyStatus = statusLine();
  comfyTest.addEventListener("click", async () => {
    comfyTest.disabled = true; setStatus(comfyStatus, true, "正在连接 ComfyUI…");
    try {
      await testComfyConnection();
      setStatus(comfyStatus, true, "ComfyUI 连接成功。");
      notify("success", "ComfyUI 连接成功。");
    } catch (error) {
      setStatus(comfyStatus, false, "ComfyUI 连接失败：" + error.message);
      notify("error", "ComfyUI 连接失败：" + error.message);
    } finally { comfyTest.disabled = false; }
  });
  content.append(actionField("ComfyUI 地址", comfyUrl, comfyTest), comfyStatus);
  [["useComfyProxy", "通过酒馆代理连接 ComfyUI"], ["llmUseProxy", "通过酒馆代理调用 LLM"]].forEach(([key, label]) => {
    const input = document.createElement("input");
    input.type = "checkbox"; input.checked = settings()[key];
    input.addEventListener("change", () => { settings()[key] = input.checked; save(); });
    content.append(settingField(label, input));
  });
  content.append(addHeading("界面"));
  const sidebarSide = document.createElement("input");
  sidebarSide.type = "range"; sidebarSide.min = "0"; sidebarSide.max = "1"; sidebarSide.step = "1";
  sidebarSide.value = settings().sidebarSide === "left" ? "0" : "1";
  sidebarSide.setAttribute("aria-label", "侧栏位置：左侧或右侧");
  const sidebarSideLabel = document.createElement("output");
  const updateSidebarSide = () => {
    const side = sidebarSide.value === "0" ? "left" : "right";
    settings().sidebarSide = side;
    sidebarSideLabel.textContent = side === "left" ? "左侧" : "右侧";
    ensureSidebar().dataset.side = side;
  };
  updateSidebarSide();
  sidebarSide.addEventListener("input", () => { updateSidebarSide(); save(); });
  const sidebarSideControl = document.createElement("div");
  sidebarSideControl.className = "scene-draw-input-action";
  sidebarSideControl.append(sidebarSide, sidebarSideLabel);
  content.append(settingField("侧栏位置（左 ↔ 右）", sidebarSideControl));
  content.append(addHeading("工作流常用参数"));
  content.append(
    settingField("UNet / 模型文件（{{modelName}}）", inputFor("modelName")),
    settingField("CLIP 文件（{{clipName}}）", inputFor("clipName")),
    settingField("VAE 文件（{{vaeName}}）", inputFor("vaeName")),
    settingField("负面提示词（{{negativePrompt}}）", inputFor("negativePrompt")),
    settingField("宽度（{{width}}）", inputFor("width", "number")),
    settingField("高度（{{height}}）", inputFor("height", "number")),
    settingField("批次数（{{batchSize}}）", inputFor("batchSize", "number")),
    settingField("种子（-1 随机；{{seed}}）", inputFor("seed", "number")),
    settingField("步数（{{steps}}）", inputFor("steps", "number")),
    settingField("CFG（{{cfg}}）", inputFor("cfg", "number")),
    settingField("采样器（{{samplerName}}）", inputFor("samplerName")),
    settingField("调度器（{{scheduler}}）", inputFor("scheduler")),
    settingField("降噪（{{denoise}}）", inputFor("denoise", "number"))
  );
  const prompt = document.createElement("textarea");
  prompt.rows = 8; prompt.value = settings().summaryPrompt; prompt.placeholder = "使用 {{message}} 代表当前 AI 回复";
  prompt.addEventListener("input", () => { settings().summaryPrompt = prompt.value; save(); });
  content.append(settingField("LLM 场景总结提示词（{{message}} = 当前 AI 回复）", prompt));
  const workflow = document.createElement("textarea");
  workflow.rows = 14; workflow.value = settings().workflow; workflow.spellcheck = false;
  workflow.addEventListener("change", () => { settings().workflow = workflow.value; save(); });
  content.append(settingField("ComfyUI API 工作流 JSON（可使用 {{prompt}}、{{negativePrompt}} 及上方参数占位符）", workflow));
  const test = document.createElement("button");
  test.type = "button"; test.className = "menu_button"; test.textContent = "验证工作流正向节点";
  test.addEventListener("click", () => { try { workflowWithPrompt("scene draw connection test"); notify("success", "工作流 JSON 和正向提示词节点有效。"); } catch (error) { notify("error", error.message); } });
  content.append(test);
  const cleanupTest = document.createElement('button');
  cleanupTest.type = 'button'; cleanupTest.className = 'menu_button'; cleanupTest.textContent = '检查图片清理服务';
  cleanupTest.addEventListener('click', async () => {
    try { await imageFileService('track'); notify('success', '图片清理服务已连接。'); }
    catch (error) { notify('error', error.message); }
  });
  content.append(cleanupTest);
  addChatExportSettings(content);
  panel.append(content);
  (document.querySelector("#extensions_settings") || document.querySelector("#extensions_settings2") || document.body).append(panel);
}
function start() {
  settings(); recoverStaleGenerationLocks(); debug("插件初始化", { version: "3.9.0" }); bindGenerationClickHandler(); bindSidebarTracking(); ensureSidebar(); addSettings(); decorateMessages();
  setTimeout(updateActiveMessage);
  observeGalleryChanges();
  eventSource.on(event_types.CHAT_LOADED, recoverAfterChatLoad);
  eventSource.on(event_types.CHAT_CHANGED, recoverAfterChatLoad);
  eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, () => setTimeout(() => { decorateMessages(); updateActiveMessage(); }));
  imageFileService('track').catch(error => debug('图片文件清理服务不可用', { reason: error.message }));
  if (event_types.CHAT_DELETED) eventSource.on(event_types.CHAT_DELETED, cleanupDeletedImages);
  if (event_types.MESSAGE_DELETED) eventSource.on(event_types.MESSAGE_DELETED, async () => {
    try { await saveChatConditional(); await cleanupDeletedImages(); }
    catch (error) { console.warn(logPrefix + ' 消息未保存，跳过图片清理', error); }
  });
}
jQuery(start);
