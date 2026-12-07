"use strict";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const STORAGE_KEY = "shiguang-notes-v1";
const MAX_FILE_SIZE = 30 * 1024 * 1024;
const SUPPORTED_EXTENSIONS = new Set([
  "docx",
  "pptx",
  "txt",
  "md",
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "webp",
]);

const TYPE_META = {
  note: { label: "手写笔记", icon: "notes" },
  link: { label: "网页收藏", icon: "link" },
  docx: { label: "Word 文档", icon: "file-text" },
  pptx: { label: "PPT 演示", icon: "presentation" },
  image: { label: "图片资料", icon: "image" },
  pdf: { label: "PDF 文档", icon: "file" },
  text: { label: "文本导入", icon: "file-text" },
};

const TAG_COLORS = ["#5b88d8", "#8c75ce", "#ef9864", "#78a176", "#d5b052", "#cf7d8f"];

const TAG_RULES = [
  { tag: "AI 学习", words: ["ai", "人工智能", "大模型", "模型", "算法", "机器学习", "智能体", "生成式"] },
  { tag: "产品思考", words: ["产品", "用户", "需求", "体验", "功能", "路线图", "访谈", "设计"] },
  { tag: "工作记录", words: ["会议", "团队", "项目", "工作", "协作", "目标", "计划", "行动项"] },
  { tag: "阅读摘录", words: ["书", "文章", "阅读", "作者", "章节", "观点", "理论", "研究"] },
  { tag: "效率方法", words: ["效率", "专注", "时间", "习惯", "流程", "方法", "系统", "工作流"] },
  { tag: "内容策略", words: ["内容", "运营", "增长", "品牌", "传播", "营销", "渠道", "受众"] },
  { tag: "灵感碎片", words: ["灵感", "想法", "创意", "点子", "尝试", "未来"] },
];

const EMPTY_STATE = {
  notes: [],
  tags: [],
  reviewed: [],
  view: "dashboard",
  activeNoteId: null,
  currentTag: null,
  libraryQuery: "",
  libraryFilter: "all",
  sortMode: "updated",
  viewMode: "grid",
  aiOpen: false,
  aiMessages: [],
  pendingFiles: [],
  importTab: "file",
  newTemplate: "blank",
  commandQuery: "",
  commandResults: [],
  commandIndex: 0,
  returnView: "notes",
};

let state = { ...EMPTY_STATE };
let saveTimer = null;

function uid(prefix = "id") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function icon(name, className = "icon") {
  return `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(value = "") {
  return escapeHtml(value).replaceAll("`", "&#096;");
}

function stripHtml(html = "") {
  const node = document.createElement("div");
  node.innerHTML = html;
  return (node.textContent || node.innerText || "").replace(/\s+/g, " ").trim();
}

function truncate(value = "", length = 70) {
  const clean = String(value).replace(/\s+/g, " ").trim();
  return clean.length > length ? `${clean.slice(0, length).trim()}…` : clean;
}

function formatRelative(dateValue) {
  const time = new Date(dateValue).getTime();
  const diff = Math.max(0, Date.now() - time);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < minute) return "刚刚";
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < day * 7) return `${Math.floor(diff / day)} 天前`;

  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
  }).format(new Date(dateValue));
}

function formatFullDate(dateValue) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(dateValue));
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes)) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function daysAgo(days, hours = 0) {
  return new Date(Date.now() - days * 86400000 - hours * 3600000).toISOString();
}

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 6) return "夜深了";
  if (hour < 12) return "早上好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

function getTagColor(name) {
  return state.tags.find((tag) => tag.name === name)?.color || "var(--green)";
}

function getNote(id) {
  return state.notes.find((note) => note.id === id);
}

function getActiveNotes() {
  return state.notes.filter((note) => !note.deleted);
}

function getTypeMeta(type) {
  return TYPE_META[type] || TYPE_META.note;
}

function readTime(note) {
  const length = stripHtml(note.content || "").length + (note.summary || "").length;
  return Math.max(1, Math.round(length / 420));
}

function createCourseSummaryNote() {
  return {
    id: "note-ai-course-review",
    title: "人工智能应用课程：理论、作业与技术实践",
    subtitle: "从人工智能应用理论、DeepSeek API 与 Codex 接入，到 GitHub 管理、网页部署与三次作业交付。",
    summary:
      "三次课程形成了一条“理解原理—调用模型—交付作品”的完整学习路径。人工智能应用以数据、算法、算力和模型为基础，通过 API 把大模型能力接入具体工具；DeepSeek API 可与 Codex 协作完成编程任务，GitHub 则负责版本管理、协作和静态网页部署。",
    keyPoints: [
      "人工智能应用不是单一模型，而是由数据、算法、算力、模型、接口和业务场景共同组成的系统。",
      "API 是应用与模型之间的连接层：应用发送输入和参数，模型返回结构化结果，再由网页或程序呈现给用户。",
      "DeepSeek API 原生支持 Responses API，可通过官方脚本或 Codex 配置文件接入 Codex，并在 CLI、桌面端和 VS Code 插件中共享配置。",
      "GitHub 用仓库、分支、提交、拉取请求、Issues、Actions 和 Pages 管理代码、协作和部署。",
      "三次作业从理论学习、AI 网页实践推进到作品上线，最终形成可访问的 AI 智能笔记网页。",
    ],
    outline: [
      "人工智能应用基础知识",
      "大模型、提示词与 API",
      "三次课程作业回顾",
      "DeepSeek API 接入 Codex",
      "GitHub 基础功能",
      "静态网页部署流程",
      "安全、局限与后续改进",
    ],
    content: `<h2>课程概览</h2>
      <p>本阶段共完成三堂课。课程从人工智能应用理论出发，学习模型 API 与开发工具的协作方式，最后通过 GitHub 完成网页项目的版本管理、上传、部署和作业交付。</p>

      <h2>一、人工智能应用的理论知识</h2>
      <div class="note-info-grid">
        <div><strong>人工智能 AI</strong><span>让机器完成感知、理解、推理、生成和决策等任务的技术总称。</span></div>
        <div><strong>机器学习</strong><span>让模型从数据中学习规律，而不是为每个问题手写全部规则。</span></div>
        <div><strong>大语言模型</strong><span>通过学习大量文本，根据上下文预测并生成内容，可用于问答、写作、编程和总结。</span></div>
        <div><strong>生成式 AI</strong><span>根据用户输入生成新的文字、图片、代码、音频或其他形式的内容。</span></div>
      </div>
      <h3>AI 应用的四个基础要素</h3>
      <ul>
        <li><strong>数据：</strong>训练和运行模型所需的原始信息与上下文。</li>
        <li><strong>算法：</strong>模型学习规律、处理输入和产生输出的方法。</li>
        <li><strong>算力：</strong>训练和运行模型所需的计算资源。</li>
        <li><strong>场景：</strong>明确 AI 要解决的真实问题，并设置可验证的目标。</li>
      </ul>
      <h3>一个典型的 AI 应用流程</h3>
      <p><strong>用户输入 → 应用处理 → API 请求 → 大模型推理 → 结果返回 → 网页或程序展示</strong></p>
      <ul>
        <li><strong>提示词 Prompt：</strong>用户给模型的任务说明，应明确目标、背景、输出格式和限制条件。</li>
        <li><strong>上下文 Context：</strong>模型完成当前任务时可以使用的对话、文档和系统信息。</li>
        <li><strong>Token：</strong>模型处理文字时使用的基本计量单位，会影响成本、速度和上下文长度。</li>
        <li><strong>推理 Inference：</strong>使用已经训练好的模型处理新输入并生成结果的过程。</li>
        <li><strong>API：</strong>让网页、应用或开发工具调用模型能力的接口。</li>
      </ul>
      <h3>使用 AI 时需要保持的判断</h3>
      <ul>
        <li>大模型可能生成看似合理但并不准确的内容，重要结论需要核对原始资料。</li>
        <li>模型知识可能滞后，实时问题应结合搜索、文件或数据库。</li>
        <li>API Key、个人资料和内部文件不能直接写进公开网页或提交到公开仓库。</li>
        <li>涉及重要决策时应保留人工确认环节，即 Human-in-the-loop。</li>
        <li>评价 AI 应用不能只看回答是否流畅，还要看准确性、稳定性、成本和安全性。</li>
      </ul>

      <h2>二、三次课程作业总览</h2>
      <div class="assignment-board">
        <div class="assignment-item">
          <span class="assignment-number">01</span>
          <div><strong>人工智能应用理论作业</strong><p>学习人工智能应用基础知识，并通过老师创建的网页提交作业成果。</p><small>交付：理论理解 + 作业提交记录</small></div>
        </div>
        <div class="assignment-item">
          <span class="assignment-number">02</span>
          <div><strong>DeepSeek API 与 Codex 实践</strong><p>学习通过 API 将 DeepSeek 接入 Codex，并使用 ChatGPT 制作网页小程序。</p><small>交付：可运行的网页小程序 + API 接入理解</small></div>
        </div>
        <div class="assignment-item">
          <span class="assignment-number">03</span>
          <div><strong>GitHub 部署与 AI 笔记网页</strong><p>学习 GitHub 的基本使用，整理人工智能应用笔记，完成网页上传、部署与作业提交。</p><small>交付：已部署的 AI 智能笔记网页</small></div>
        </div>
      </div>
      <p>老师创建的作业提交入口：<a href="https://github.com/D2RS-2026autumn/members/pull/50/changes" target="_blank" rel="noreferrer">打开 GitHub 作业页面</a>。</p>

      <h2>三、通过 API 将 DeepSeek 接入 Codex</h2>
      <p>Codex 通过 Responses API 与模型通信，DeepSeek API 原生支持该格式。Codex CLI、ChatGPT 桌面端和 VS Code 的 Codex 插件共用配置文件，因此配置一次即可在多个客户端使用 DeepSeek 模型。</p>
      <h3>准备工作</h3>
      <ol class="course-steps">
        <li>安装 Codex CLI 或 ChatGPT 桌面端，并至少启动一次，确保本机已生成 <code>~/.codex</code> 配置目录。</li>
        <li>登录 DeepSeek Platform，创建 API Key。密钥通常以 <code>sk-</code> 开头。</li>
        <li>确认 Codex 可以正常启动。若要使用 Alpha Search，官方文档建议 Codex 版本不低于 <code>0.164</code>。</li>
      </ol>
      <h3>推荐方式：运行官方一键配置脚本</h3>
      <p>Windows PowerShell：</p>
      <pre class="note-code"><code>irm https://cdn.deepseek.com/api-docs/codex-deepseek-setup-en.ps1 | iex</code></pre>
      <p>macOS / Linux：</p>
      <pre class="note-code"><code>bash &lt;(curl -fsSL https://cdn.deepseek.com/api-docs/codex-deepseek-setup-en.sh)</code></pre>
      <p>运行后按菜单选择模型，并输入自己的 DeepSeek API Key。脚本会备份原配置、生成模型目录并更新 Codex 配置。建议只在确认脚本来自官方地址后执行。</p>
      <h3>手动配置方式</h3>
      <ol class="course-steps">
        <li>先按照 DeepSeek 官方文档创建 <code>~/.codex/models.json</code>，向 Codex 声明模型名称、上下文长度、推理档位和工具调用能力。</li>
        <li>编辑 <code>~/.codex/config.toml</code>，添加 DeepSeek 模型提供方。</li>
        <li>把自己的 API Key 填入配置中的密钥字段，绝不能把真实密钥提交到 GitHub。</li>
        <li>重启 Codex，使配置生效。</li>
      </ol>
      <pre class="note-code"><code>model = "deepseek-flash"
model_provider = "deepseek"
preferred_auth_method = "apikey"
forced_login_method = "api"
model_reasoning_effort = "high"
model_catalog_json = "~/.codex/models.json"

[model_providers.deepseek]
name = "deepseek"
base_url = "https://api.deepseek.com/"
wire_api = "responses"
experimental_bearer_token = "sk-你的密钥"</code></pre>
      <p>可选的模型包括 <code>deepseek-flash</code> 和 <code>deepseek-v4-pro</code>。前者支持图片输入，适合日常开发；后者适合更复杂的编程与推理任务。</p>
      <h3>验证接入是否成功</h3>
      <ol class="course-steps">
        <li>在终端进入项目目录，执行 <code>codex</code>。</li>
        <li>确认启动信息中显示的模型是 DeepSeek，而不是原来的默认模型。</li>
        <li>桌面端模型选择器可能显示模型名称或“自定义”；VS Code 插件与 CLI 共用同一份配置。</li>
        <li>发送一个简单编程问题，检查回复、工具调用和文件修改是否正常。</li>
      </ol>
      <blockquote>安全提醒：配置文件会保存 API Key，不能分享、截图或上传到公开仓库。切换第三方模型后，原有 ChatGPT 会话不会消失，只会按登录方式分组显示。</blockquote>

      <h2>四、GitHub 的基本功能</h2>
      <div class="note-info-grid">
        <div><strong>Repository 仓库</strong><span>保存代码、文件和完整修改历史，是 GitHub 项目的基本单位。</span></div>
        <div><strong>Branch 分支</strong><span>在不影响主分支的情况下开发新功能或修改内容。</span></div>
        <div><strong>Commit 提交</strong><span>记录一次有说明的文件变更，形成可追溯的版本历史。</span></div>
        <div><strong>Pull Request PR</strong><span>请求把某个分支的修改合并到另一个分支，支持审查、讨论和作业提交。</span></div>
        <div><strong>Issue 问题</strong><span>记录任务、Bug、需求或讨论，适合项目管理。</span></div>
        <div><strong>GitHub Actions</strong><span>自动执行构建、测试和部署等工作流。</span></div>
        <div><strong>GitHub Pages</strong><span>直接托管 HTML、CSS、JavaScript 等静态网站文件。</span></div>
        <div><strong>Fork / Clone</strong><span>复制或下载仓库，用于参与他人项目或在本机开发。</span></div>
      </div>
      <h3>GitHub Pages 部署步骤</h3>
      <ol class="course-steps">
        <li>创建或进入存放 AI 笔记网页的 GitHub 仓库，确保主要文件位于发布目录中。</li>
        <li>上传 <code>index.html</code>、<code>styles.css</code> 和 <code>app.js</code>，并提交到仓库。</li>
        <li>打开仓库的 <strong>Settings → Pages</strong>。</li>
        <li>在 Build and deployment 中将 Source 设置为 <strong>Deploy from a branch</strong>。</li>
        <li>选择 <code>main</code> 分支和根目录 <code>/ (root)</code>，保存配置。</li>
        <li>等待 GitHub 构建。官方说明可能需要最多 10 分钟。</li>
        <li>在 Pages 页面点击 Visit site，检查网页是否可以正常访问和交互。</li>
      </ol>
      <p>GitHub Pages 只托管静态文件，不支持 PHP、Python 等服务端语言。本项目全部由 HTML、CSS 和 JavaScript 构成，因此适合直接部署。</p>

      <h2>五、学习收获与后续改进</h2>
      <ul>
        <li>能够解释 AI、机器学习、大模型和生成式 AI 的基本区别。</li>
        <li>理解 API 如何连接应用与大模型，以及提示词、上下文和 Token 的作用。</li>
        <li>能够根据官方文档把 DeepSeek 配置为 Codex 的模型提供方。</li>
        <li>能够使用 GitHub 管理项目版本，并通过 Pages 部署静态网页。</li>
        <li>后续可以继续补充图片 OCR、在线文档解析、云端 API 摘要和账号同步功能。</li>
      </ul>
      <p><strong>参考资料：</strong>
        <a href="https://api-docs.deepseek.com/zh-cn/quick_start/agent_integrations/codex/" target="_blank" rel="noreferrer">DeepSeek 接入 Codex</a> ·
        <a href="https://api-docs.deepseek.com/zh-cn/guides/responses_api/" target="_blank" rel="noreferrer">DeepSeek Responses API</a> ·
        <a href="https://docs.github.com/en/pages/quickstart" target="_blank" rel="noreferrer">GitHub Pages Quickstart</a> ·
        <a href="https://docs.github.com/en/repositories/creating-and-managing-repositories/about-repositories" target="_blank" rel="noreferrer">GitHub 仓库基础</a>
      </p>`,
    tags: ["AI 学习", "工作记录"],
    type: "note",
    source: {
      label: "人工智能应用课程",
      detail: "课程总结 · 理论 / API / GitHub",
      url: "https://github.com/D2RS-2026autumn/members/pull/50/changes",
    },
    courseVersion: 3,
    favorite: true,
    deleted: false,
    views: 1,
    createdAt: daysAgo(0, 1),
    updatedAt: new Date().toISOString(),
  };
}

function seedData() {
  const tags = [
    { name: "AI 学习", color: "#5b88d8" },
    { name: "产品思考", color: "#8c75ce" },
    { name: "工作记录", color: "#ef9864" },
    { name: "阅读摘录", color: "#78a176" },
    { name: "效率方法", color: "#57a48d" },
    { name: "内容策略", color: "#d5b052" },
  ];

  const notes = [
    createCourseSummaryNote(),
    {
      id: "note-ai-product",
      title: "AI 产品设计：从工具到伙伴",
      subtitle: "真正有效的 AI 产品，不是把聊天框塞进所有页面，而是重新设计人与系统的协作边界。",
      summary:
        "AI 产品体验的关键，在于让系统主动理解上下文、降低表达成本，同时把最终控制权留给用户。好的智能功能应当可解释、可撤销，并在关键节点提供恰到好处的建议。",
      keyPoints: [
        "从“用户执行每一步”转向“用户表达目标，系统协助完成过程”。",
        "透明的状态反馈比拟人化表达更能建立信任。",
        "所有自动操作都应该可见、可撤销、可接管。",
        "优先优化高频任务中的微小阻力，而不是追逐宏大的全自动场景。",
      ],
      outline: [
        "人与 AI 的协作边界",
        "降低表达成本",
        "建立可控的信任",
        "设计可恢复的智能流程",
      ],
      content: `<h2>一句话结论</h2>
        <p>AI 产品的高级感不在于“更会聊天”，而在于让用户用更低的认知成本完成更重要的事情。</p>
        <h2>设计与系统的新关系</h2>
        <p>传统软件要求用户先理解功能，再按步骤操作。智能产品则可以先理解用户的目标，主动准备选项，再把最终决定交还给用户。设计重点因此从“把按钮放对”转向“如何组织一段协作关系”。</p>
        <blockquote>好的 AI 体验不是替用户做决定，而是让决定变得更轻松。</blockquote>
        <h2>三个值得关注的设计原则</h2>
        <ul>
          <li><strong>渐进式主动：</strong>先完成低风险、高确定性的小动作，再逐步请求更多权限。</li>
          <li><strong>过程可见：</strong>告诉用户系统正在读什么、做什么、还缺什么。</li>
          <li><strong>随时接管：</strong>用户能够暂停、修改或撤销系统行为，并且清楚知道如何回到原状态。</li>
        </ul>
        <h2>我的启发</h2>
        <p>在评估一个 AI 功能时，不要只问“它能生成什么”，还要问：它节省了哪一步？用户是否能预见结果？失败时是否容易恢复？</p>`,
      tags: ["AI 学习", "产品思考"],
      type: "link",
      source: {
        label: "Nielsen Norman Group",
        detail: "AI & UX · 网页文章",
        url: "https://www.nngroup.com/",
      },
      favorite: true,
      deleted: false,
      views: 24,
      createdAt: daysAgo(6),
      updatedAt: daysAgo(0, 2),
    },
    {
      id: "note-content-strategy",
      title: "2026 内容增长策略",
      subtitle: "从流量分发转向信任积累：用稳定的观点和可复用的内容资产建立长期影响力。",
      summary:
        "内容策略的核心从追逐单次曝光，转向持续积累可被搜索、引用和复用的知识资产。团队应围绕少量高价值主题建立内容支柱，再通过多形态分发验证反馈。",
      keyPoints: [
        "先定义 3 个可持续投入的核心主题，避免内容方向过度分散。",
        "一篇深度内容应被拆解为短内容、邮件、演示和销售素材。",
        "用收藏、回访、引用和线索质量替代单一阅读量指标。",
        "季度复盘关注内容资产复用率，而不是发布数量。",
      ],
      outline: ["重新定义内容目标", "建立主题支柱", "内容的多形态复用", "衡量长期价值"],
      content: `<h2>核心方向</h2>
        <p>2026 年的内容竞争不再是谁发得更多，而是谁能在特定问题上形成稳定、可信、持续更新的答案。</p>
        <h2>策略调整</h2>
        <ul>
          <li>将 70% 的创作资源投入三个长期主题。</li>
          <li>每篇深度内容至少规划三种二次分发形式。</li>
          <li>建立观点库，让品牌表达在不同渠道保持一致。</li>
        </ul>
        <h2>衡量方式</h2>
        <p>从曝光指标转向资产指标：搜索入口占比、回访率、内容复用次数、有效线索和用户主动收藏。</p>`,
      tags: ["内容策略", "工作记录"],
      type: "pptx",
      source: {
        label: "内容增长策略_2026.pptx",
        detail: "演示文稿 · 18 页",
        url: "",
      },
      favorite: false,
      deleted: false,
      views: 12,
      createdAt: daysAgo(3),
      updatedAt: daysAgo(1, 1),
    },
    {
      id: "note-deep-work",
      title: "深度工作：注意力是一种能力",
      subtitle: "专注并不是意志力的偶然结果，而是环境、仪式和边界共同塑造的稳定状态。",
      summary:
        "高强度专注需要被系统保护。减少任务切换、为深度工作设置固定时段，并通过明确的结束仪式让大脑从高负荷状态退出，可以显著提升认知产出。",
      keyPoints: [
        "碎片化不是时间问题，而是注意力恢复成本的问题。",
        "固定的开始仪式能降低进入专注状态的门槛。",
        "用清晰的结束动作，避免工作状态持续侵入休息时间。",
      ],
      outline: ["注意力的真实成本", "建立深度工作仪式", "划定沟通边界", "恢复与复盘"],
      content: `<h2>摘录与思考</h2>
        <p>当我们频繁在任务之间切换时，真正被消耗掉的不只是几分钟，而是重新构建上下文所需的完整注意力。</p>
        <blockquote>专注不是把更多事情塞进一天，而是让最重要的事情获得完整的时间。</blockquote>
        <h2>可以立即尝试</h2>
        <ul>
          <li>每天保留一个 90 分钟、不接收消息的深度时段。</li>
          <li>开始前写下本轮唯一目标，结束后记录真实产出。</li>
          <li>把“随时响应”改为明确的沟通窗口。</li>
        </ul>`,
      tags: ["阅读摘录", "效率方法"],
      type: "image",
      source: {
        label: "深度工作_读书卡片.jpg",
        detail: "图片资料 · 书摘",
        url: "",
      },
      favorite: true,
      deleted: false,
      views: 31,
      createdAt: daysAgo(12),
      updatedAt: daysAgo(2, 3),
    },
    {
      id: "note-user-interview",
      title: "用户访谈：从需求到洞察",
      subtitle: "不要急着验证自己的答案，先理解用户真实经历中的犹豫、替代方案和情绪节点。",
      summary:
        "访谈的有效性来自对具体经历的追问，而不是对抽象观点的收集。通过回顾最近一次真实行为、识别替代方案和情绪阻力，可以更准确地判断需求强度。",
      keyPoints: [
        "问题应聚焦最近一次真实发生的行为，而非假设性偏好。",
        "用户当前使用的替代方案，往往比口头需求更能说明问题。",
        "记录犹豫和绕行，它们通常隐藏着真实的理解门槛。",
        "访谈结束后 24 小时内完成事实与解释分离的记录。",
      ],
      outline: ["访谈目标", "关键发现", "用户阻力", "下一步验证"],
      content: `<h2>访谈目标</h2>
        <p>理解用户在整理资料和工作交接时的真实流程，以及现有工具在哪些节点造成了中断。</p>
        <h2>关键发现</h2>
        <ul>
          <li>用户并不缺少收藏工具，缺少的是“后来找得到并用得上”的机制。</li>
          <li>手工整理往往发生在任务结束后，此时上下文已经大量流失。</li>
          <li>用户愿意接受自动整理，但需要在写入知识库前做一次确认。</li>
        </ul>
        <h2>下一步</h2>
        <p>验证“导入后先给出摘要，再确认保存”的流程是否能降低整理负担，同时保持用户信任。</p>`,
      tags: ["产品思考", "工作记录"],
      type: "docx",
      source: {
        label: "用户访谈记录_11月.docx",
        detail: "Word 文档 · 6 位用户",
        url: "",
      },
      favorite: false,
      deleted: false,
      views: 19,
      createdAt: daysAgo(8),
      updatedAt: daysAgo(3, 4),
    },
    {
      id: "note-roadmap",
      title: "Q4 产品路线图讨论",
      subtitle: "优先解决知识入库后的可信整理和再次发现，而不是继续扩展导入渠道。",
      summary:
        "团队决定把下一阶段重点放在自动整理质量、来源追溯和跨内容检索。会议同时明确了数据隐私边界：默认在本地处理，用户主动触发的联网能力必须清晰说明。",
      keyPoints: [
        "自动摘要必须保留原文入口，避免生成内容与原意脱节。",
        "来源信息将作为知识条目的基础属性，而非附加信息。",
        "先完成网页、Word、PPT 和图片的导入闭环。",
        "下次评审需要展示从导入到再次检索的完整路径。",
      ],
      outline: ["本期目标", "优先级", "待确认问题", "行动项"],
      content: `<h2>会议结论</h2>
        <p>下个版本不追求功能数量，集中把“导入—理解—确认—再次找到”的主路径做顺。</p>
        <h2>行动项</h2>
        <ul>
          <li>完善文档解析后的标题、摘要与关键观点提取。</li>
          <li>为每条笔记增加可追溯的来源卡片。</li>
          <li>补充回收站、收藏与最近浏览，形成完整的信息生命周期。</li>
        </ul>`,
      tags: ["工作记录", "产品思考"],
      type: "note",
      source: {
        label: "Q4 产品路线图讨论",
        detail: "手写笔记 · 产品团队",
        url: "",
      },
      favorite: false,
      deleted: false,
      views: 8,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      id: "note-learning-org",
      title: "学习型组织的五个信号",
      subtitle: "真正的学习文化，不是分享更多资料，而是让新知识更快改变团队的实际行动。",
      summary:
        "学习型组织会主动暴露问题、缩短反馈周期，并把复盘结果沉淀为可执行的方法。知识管理的目标不是收藏量，而是提高团队做出更好判断的速度。",
      keyPoints: [
        "成员可以安全地讨论失败和未知，而不必先证明自己正确。",
        "新知识会被转化为流程、模板或决策规则。",
        "跨团队的信息流动速度是组织学习能力的重要指标。",
        "复盘关注系统原因，不把问题简化成个人责任。",
      ],
      outline: ["心理安全", "反馈速度", "知识沉淀", "跨界连接", "行动验证"],
      content: `<h2>五个信号</h2>
        <ul>
          <li>失败可以公开讨论，并被快速转化为经验。</li>
          <li>团队对新信息的响应时间持续缩短。</li>
          <li>隐性经验会主动沉淀为可复用的方法。</li>
          <li>不同团队之间的知识流动足够顺畅。</li>
          <li>学习成果最终体现在决策质量和行动变化上。</li>
        </ul>`,
      tags: ["阅读摘录", "工作记录"],
      type: "link",
      source: {
        label: "Harvard Business Review",
        detail: "组织管理 · 网页文章",
        url: "https://hbr.org/",
      },
      favorite: false,
      deleted: false,
      views: 14,
      createdAt: daysAgo(16),
      updatedAt: daysAgo(5),
    },
  ];

  return { notes, tags };
}

function loadData() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const data = JSON.parse(stored);
      state.notes = Array.isArray(data.notes) ? data.notes : [];
      state.tags = Array.isArray(data.tags) ? data.tags : [];
      state.reviewed = Array.isArray(data.reviewed) ? data.reviewed : [];
      const existingCourseNote = state.notes.find((note) => note.id === "note-ai-course-review");
      let courseNoteChanged = false;
      if (!existingCourseNote) {
        const courseNote = createCourseSummaryNote();
        state.notes.unshift(courseNote);
        courseNoteChanged = true;
      } else if ((existingCourseNote.courseVersion || 1) < 3) {
        const refreshedCourseNote = createCourseSummaryNote();
        Object.assign(existingCourseNote, refreshedCourseNote, {
          id: existingCourseNote.id,
          createdAt: existingCourseNote.createdAt,
          favorite: existingCourseNote.favorite,
          views: existingCourseNote.views,
        });
        courseNoteChanged = true;
      }
      if (courseNoteChanged) {
        const latestCourseNote = state.notes.find((note) => note.id === "note-ai-course-review");
        latestCourseNote.tags.forEach((tagName) => {
          if (!state.tags.some((tag) => tag.name === tagName)) {
            state.tags.push({
              name: tagName,
              color: TAG_COLORS[state.tags.length % TAG_COLORS.length],
            });
          }
        });
        persist();
      }
      return;
    }
  } catch (error) {
    console.warn("无法读取本地数据，将使用示例内容。", error);
  }

  const seeded = seedData();
  state.notes = seeded.notes;
  state.tags = seeded.tags;
  state.reviewed = ["note-ai-product", "note-deep-work", "note-roadmap"];
  persist();
}

function persist() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        notes: state.notes,
        tags: state.tags,
        reviewed: state.reviewed.filter((id) => getNote(id) && !getNote(id).deleted).slice(0, 18),
      }),
    );
  } catch (error) {
    console.warn("本地存储失败", error);
    showToast("浏览器存储空间不足，请删除过大的图片或旧笔记", "error");
  }
}

let attachmentDbPromise = null;

function getAttachmentDatabase() {
  if (!("indexedDB" in window)) return Promise.reject(new Error("当前浏览器不支持文件存储"));
  if (attachmentDbPromise) return attachmentDbPromise;
  attachmentDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open("shiguang-attachments", 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("files")) {
        database.createObjectStore("files", { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return attachmentDbPromise;
}

async function storeAttachment(id, file) {
  const database = await getAttachmentDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction("files", "readwrite");
    transaction.objectStore("files").put({
      id,
      name: file.name,
      type: file.type,
      size: file.size,
      lastModified: file.lastModified,
      blob: file,
    });
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
}

async function getAttachment(id) {
  const database = await getAttachmentDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction("files", "readonly").objectStore("files").get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

async function deleteAttachment(id) {
  if (!id) return;
  try {
    const database = await getAttachmentDatabase();
    await new Promise((resolve, reject) => {
      const transaction = database.transaction("files", "readwrite");
      transaction.objectStore("files").delete(id);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
  } catch (error) {
    console.warn("附件删除失败", error);
  }
}

async function downloadAttachment(id, fallbackName = "附件") {
  try {
    const attachment = await getAttachment(id);
    if (!attachment?.blob) throw new Error("没有找到原始文件");
    const objectUrl = URL.createObjectURL(attachment.blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = attachment.name || fallbackName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    showToast("正在下载原始文件");
  } catch (error) {
    showToast(error.message || "原始文件不可用", "error");
  }
}

function saveNotePatch(noteId, patch, options = {}) {
  const note = getNote(noteId);
  if (!note) return;
  Object.assign(note, patch, { updatedAt: new Date().toISOString() });
  persist();
  updateSidebarStats();
  renderSidebarTags();
  if (options.toast) showToast(options.toast);
}

function noteCard(note) {
  const meta = getTypeMeta(note.type);
  const colors = ["green", "orange", "blue", "violet"];
  const color = colors[state.notes.indexOf(note) % colors.length];
  const excerpt = note.subtitle || truncate(stripHtml(note.content), 92);

  return `<article class="note-card" data-note-id="${escapeAttr(note.id)}" data-color="${color}">
    <div class="note-card-top">
      <span class="note-type" data-type="${escapeAttr(note.type)}">
        ${icon(meta.icon)}
        ${escapeHtml(meta.label)}
      </span>
      <button class="note-more" data-action="toggle-favorite-card" data-id="${escapeAttr(note.id)}"
        aria-label="${note.favorite ? "取消收藏" : "收藏"}" title="${note.favorite ? "取消收藏" : "收藏"}"
        style="${note.favorite ? "color:var(--orange);opacity:1" : ""}">
        ${icon("star")}
      </button>
    </div>
    <h3>${escapeHtml(note.title)}</h3>
    <p>${escapeHtml(excerpt)}</p>
    <div class="note-card-tags">
      ${note.tags.slice(0, 2).map((tag) => `<span class="mini-tag">${escapeHtml(tag)}</span>`).join("")}
    </div>
    <div class="note-card-foot">
      <span class="note-foot-left">${icon("clock")}${formatRelative(note.updatedAt)}</span>
      <span>${readTime(note)} 分钟阅读</span>
    </div>
  </article>`;
}

function renderDashboard() {
  const activeNotes = getActiveNotes().sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  const recentNotes = activeNotes.slice(0, 3);
  const focusNote = activeNotes[0];
  const activities = activeNotes.slice(0, 4);
  const totalTags = state.tags.length;

  $("#appView").innerHTML = `
    <div class="dashboard-top">
      <section class="hero-card">
        <div class="hero-content">
          <span class="hero-badge">${icon("sparkles")} AI 知识整理空间</span>
          <h1>把零散资料，变成<em>可用的知识</em></h1>
          <p>链接、文档、图片和灵感，交给拾光自动提炼。少花时间整理，多花时间思考。</p>
          <div class="hero-actions">
            <button class="btn btn-primary" data-action="open-import">
              ${icon("upload")} 导入一份资料
            </button>
            <button class="btn btn-dark-ghost" data-action="new-note">
              ${icon("plus")} 新建笔记
            </button>
          </div>
        </div>
        <div class="knowledge-visual" aria-hidden="true">
          <span class="orbit one"></span>
          <span class="orbit two"></span>
          <span class="orbit three"></span>
          <span class="orbit-core">${icon("sparkles")}</span>
          <span class="orbit-node n1">${icon("link")}</span>
          <span class="orbit-node n2">${icon("file-text")}</span>
          <span class="orbit-node n3">${icon("presentation")}</span>
          <span class="orbit-node n4">${icon("image")}</span>
        </div>
      </section>

      <div class="aside-stack">
        ${
          focusNote
            ? `<section class="focus-card">
                <div class="card-kicker"><span>继续阅读</span><span>${formatRelative(focusNote.updatedAt)}</span></div>
                <div class="focus-title">
                  <span class="focus-icon">${icon(getTypeMeta(focusNote.type).icon)}</span>
                  <div>
                    <strong>${escapeHtml(truncate(focusNote.title, 32))}</strong>
                    <small>${focusNote.tags[0] ? escapeHtml(focusNote.tags[0]) : "未分类"} · ${readTime(focusNote)} 分钟</small>
                  </div>
                </div>
                <div class="focus-progress">
                  <div class="track"><span></span></div>
                  <small><span>上次阅读进度</span><strong>68%</strong></small>
                </div>
              </section>`
            : `<section class="focus-card">
                <div class="card-kicker"><span>开始记录</span><span>今天</span></div>
                <div class="focus-title"><span class="focus-icon">${icon("notes")}</span><div><strong>还没有笔记</strong><small>创建第一条知识</small></div></div>
              </section>`
        }
        <button class="quick-import-card" data-action="open-import" style="text-align:left">
          <span class="quick-import-content">
            <span class="quick-import-icon">${icon("zap")}</span>
            <span class="quick-import-copy"><strong>快速收纳</strong><span>拖入文件或粘贴链接</span></span>
            <span class="quick-import-arrow">${icon("arrow-right")}</span>
          </span>
        </button>
      </div>
    </div>

    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">最近笔记</h2>
          <div class="section-subline">从上次停下的地方继续，或发现新的连接。</div>
        </div>
        <button class="text-link" data-view="notes">查看全部 ${icon("arrow-right")}</button>
      </div>
      <div class="note-grid">
        ${
          recentNotes.length
            ? recentNotes.map(noteCard).join("")
            : `<div class="empty-state">
                <span class="empty-art">${icon("notes")}</span>
                <h3>让第一条笔记发生</h3>
                <p>导入一份资料，或者从一个小想法开始。拾光会帮你把内容整理清楚。</p>
                <button class="btn btn-primary" data-action="new-note">${icon("plus")} 新建笔记</button>
              </div>`
        }
      </div>
    </section>

    <div class="dashboard-bottom">
      <section class="insight-card">
        <div class="insight-head">
          <span class="ai-mini">${icon("sparkles")}</span>
          <strong>今日知识连接</strong>
          <span>基于 ${Math.min(activeNotes.length, 8)} 条近期笔记</span>
        </div>
        <h3>“减少表达成本”正在成为 AI 产品与个人知识管理共同的设计原则。</h3>
        <p>你的笔记中反复出现了「上下文」「自动整理」与「可撤销」：人们期待智能系统更主动，但不愿失去对过程的理解和控制。</p>
        <div class="insight-actions">
          <button data-action="open-ai">继续追问</button>
          <button data-view="notes">查看相关笔记</button>
        </div>
      </section>

      <section class="activity-card">
        <div class="card-kicker"><span>最近动态</span><span>${totalTags} 个分区</span></div>
        <div class="activity-list">
          ${activities
            .map(
              (note) => `<div class="activity-item">
                <span class="activity-icon">${icon(getTypeMeta(note.type).icon)}</span>
                <span class="activity-copy">
                  <strong>${escapeHtml(truncate(note.title, 28))}</strong>
                  <span>更新了${getTypeMeta(note.type).label}</span>
                </span>
                <time>${formatRelative(note.updatedAt)}</time>
              </div>`,
            )
            .join("")}
        </div>
      </section>
    </div>`;
}

function renderLibrary(kind = "notes") {
  const isFavorite = kind === "favorites";
  const isRecent = kind === "recent";
  const isTag = kind === "tag";
  let notes;

  if (isFavorite) {
    notes = getActiveNotes().filter((note) => note.favorite);
  } else if (isRecent) {
    notes = state.reviewed.map(getNote).filter((note) => note && !note.deleted);
  } else if (isTag) {
    notes = getActiveNotes().filter((note) => note.tags.includes(state.currentTag));
  } else {
    notes = [...getActiveNotes()];
  }

  const query = state.libraryQuery.trim().toLowerCase();
  if (query) {
    notes = notes.filter((note) =>
      [note.title, note.subtitle, stripHtml(note.content), note.tags.join(" "), note.source?.label]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }

  if (state.libraryFilter !== "all") {
    notes = notes.filter((note) => {
      if (state.libraryFilter === "file") return ["docx", "pptx", "pdf"].includes(note.type);
      if (state.libraryFilter === "image") return note.type === "image";
      return note.type === state.libraryFilter;
    });
  }

  const sorters = {
    updated: (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt),
    created: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    title: (a, b) => a.title.localeCompare(b.title, "zh-CN"),
  };
  notes.sort(sorters[state.sortMode] || sorters.updated);

  const titles = {
    notes: ["全部笔记", "你的每一条记录，都在形成一张属于自己的知识网络。"],
    favorites: ["我的收藏", "把值得反复阅读的内容，放在伸手可及的位置。"],
    recent: ["最近浏览", "回到刚才读到的位置，让思考保持连续。"],
    tag: [state.currentTag || "知识分区", `「${state.currentTag || ""}」中的全部记录与资料。`],
  };
  const [heading, subheading] = titles[kind] || titles.notes;

  $("#appView").innerHTML = `
    <header class="page-heading">
      <div>
        <h1>${escapeHtml(heading)}</h1>
        <p>${escapeHtml(subheading)}</p>
      </div>
      <button class="btn btn-primary" data-action="open-import">${icon("plus")} 添加内容</button>
    </header>

    <div class="library-tools">
      <label class="library-search">
        ${icon("search")}
        <input id="librarySearchInput" type="search" value="${escapeAttr(state.libraryQuery)}" placeholder="在当前视图中搜索…" />
      </label>
      <div class="filter-pills">
        ${[
          ["all", "全部"],
          ["note", "手记"],
          ["link", "网页"],
          ["file", "文档"],
          ["image", "图片"],
        ]
          .map(
            ([value, label]) =>
              `<button class="filter-pill ${state.libraryFilter === value ? "active" : ""}" data-filter="${value}">${label}</button>`,
          )
          .join("")}
      </div>
      <div class="filter-select">
        <select id="sortSelect" aria-label="排序方式">
          <option value="updated" ${state.sortMode === "updated" ? "selected" : ""}>最近更新</option>
          <option value="created" ${state.sortMode === "created" ? "selected" : ""}>创建时间</option>
          <option value="title" ${state.sortMode === "title" ? "selected" : ""}>标题排序</option>
        </select>
        ${icon("chevron-down")}
      </div>
      <div class="view-toggle">
        <button class="${state.viewMode === "grid" ? "active" : ""}" data-mode="grid" aria-label="网格视图">${icon("grid")}</button>
        <button class="${state.viewMode === "list" ? "active" : ""}" data-mode="list" aria-label="列表视图">${icon("list")}</button>
      </div>
    </div>

    <div class="section-head" style="margin-bottom:10px">
      <span class="section-subline">${notes.length} 条内容</span>
      ${query ? `<button class="text-link" data-action="clear-library-search">清除搜索 ${icon("x")}</button>` : ""}
    </div>

    ${
      notes.length
        ? state.viewMode === "grid"
          ? `<div class="note-grid library-grid">${notes.map(noteCard).join("")}</div>`
          : renderNoteList(notes)
        : `<div class="empty-state">
            <span class="empty-art">${icon(isFavorite ? "star" : "search")}</span>
            <h3>${query ? "没有找到匹配内容" : isFavorite ? "收藏夹还是空的" : "这里还没有笔记"}</h3>
            <p>${query ? "试试更短的关键词，或者切换到全部内容。" : "导入资料、创建手记，或者收藏值得反复阅读的内容。"}</p>
            <button class="btn btn-primary" data-action="${query ? "clear-library-search" : "open-import"}">
              ${icon(query ? "x" : "plus")} ${query ? "清除搜索" : "添加内容"}
            </button>
          </div>`
    }`;
}

function renderNoteList(notes) {
  return `<div class="note-list-view">
    ${notes
      .map((note) => {
        const meta = getTypeMeta(note.type);
        return `<div class="note-list-row" data-note-id="${escapeAttr(note.id)}">
          <span class="list-type-icon" data-type="${escapeAttr(note.type)}">${icon(meta.icon)}</span>
          <span class="list-title">
            <strong>${escapeHtml(note.title)}</strong>
            <small>${escapeHtml(note.subtitle || truncate(stripHtml(note.content), 65))}</small>
          </span>
          <span class="list-row-tags">${note.tags.slice(0, 2).map((tag) => `<span class="mini-tag">${escapeHtml(tag)}</span>`).join("")}</span>
          <time class="list-row-date">${formatRelative(note.updatedAt)}</time>
          <button class="note-more" style="opacity:1" data-action="toggle-favorite-card" data-id="${escapeAttr(note.id)}" aria-label="收藏">
            ${icon("star")}
          </button>
        </div>`;
      })
      .join("")}
  </div>`;
}

function renderSources() {
  const sources = getActiveNotes()
    .filter((note) => ["link", "docx", "pptx", "pdf", "image", "text"].includes(note.type))
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  const webCount = sources.filter((note) => note.type === "link").length;
  const docCount = sources.filter((note) => ["docx", "pptx", "pdf"].includes(note.type)).length;
  const imageCount = sources.filter((note) => note.type === "image").length;

  $("#appView").innerHTML = `
    <header class="page-heading">
      <div>
        <h1>来源库</h1>
        <p>网站与文件集中收纳，每份资料都能追溯到整理后的笔记。</p>
      </div>
      <button class="btn btn-primary" data-action="open-import">${icon("upload")} 添加来源</button>
    </header>
    <div class="source-stats">
      <div class="source-stat source-stat-main">
        <span class="source-stat-icon">${icon("folder")}</span>
        <span><strong>${sources.length}</strong><small>全部来源</small></span>
      </div>
      <div class="source-stat">
        <span class="source-stat-icon blue">${icon("link")}</span>
        <span><strong>${webCount}</strong><small>网页收藏</small></span>
      </div>
      <div class="source-stat">
        <span class="source-stat-icon orange">${icon("file-text")}</span>
        <span><strong>${docCount}</strong><small>文档与 PPT</small></span>
      </div>
      <div class="source-stat">
        <span class="source-stat-icon violet">${icon("image")}</span>
        <span><strong>${imageCount}</strong><small>图片资料</small></span>
      </div>
    </div>
    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">全部来源</h2>
          <div class="section-subline">点击任意来源，查看它对应的整理笔记。</div>
        </div>
      </div>
      ${
        sources.length
          ? `<div class="note-grid library-grid">${sources.map(noteCard).join("")}</div>`
          : `<div class="empty-state">
              <span class="empty-art">${icon("folder-plus")}</span>
              <h3>把资料收进来</h3>
              <p>网页、Word、PPT 和图片都会保存在来源库中，并与整理后的笔记保持关联。</p>
              <button class="btn btn-primary" data-action="open-import">${icon("upload")} 添加来源</button>
            </div>`
      }
    </section>`;
}

function renderTrash() {
  const deletedNotes = state.notes
    .filter((note) => note.deleted)
    .sort((a, b) => new Date(b.deletedAt || b.updatedAt) - new Date(a.deletedAt || a.updatedAt));

  $("#appView").innerHTML = `
    <header class="page-heading">
      <div>
        <h1>废纸篓</h1>
        <p>暂时离开的内容会留在这里。恢复或彻底删除由你决定。</p>
      </div>
      ${
        deletedNotes.length
          ? `<button class="btn btn-ghost" data-action="empty-trash">${icon("trash")} 清空废纸篓</button>`
          : ""
      }
    </header>
    ${
      deletedNotes.length
        ? `<div class="trash-grid">
            ${deletedNotes
              .map((note) => {
                const meta = getTypeMeta(note.type);
                return `<article class="trash-card" data-note-id="${escapeAttr(note.id)}">
                  <div class="note-card-top">
                    <span class="note-type" data-type="${escapeAttr(note.type)}">${icon(meta.icon)}${meta.label}</span>
                    <span class="trash-date">${formatRelative(note.deletedAt || note.updatedAt)}删除</span>
                  </div>
                  <h3>${escapeHtml(note.title)}</h3>
                  <p>${escapeHtml(note.subtitle || truncate(stripHtml(note.content), 90))}</p>
                  <div class="trash-actions">
                    <button class="btn btn-ghost" data-action="restore-note" data-id="${escapeAttr(note.id)}">${icon("restore")} 恢复</button>
                    <button class="toolbar-btn danger-text" data-action="delete-forever" data-id="${escapeAttr(note.id)}">永久删除</button>
                  </div>
                </article>`;
              })
              .join("")}
          </div>`
        : `<div class="empty-state">
            <span class="empty-art">${icon("trash")}</span>
            <h3>废纸篓是空的</h3>
            <p>你移入废纸篓的笔记会暂时保存在这里。</p>
            <button class="btn btn-primary" data-view="notes">${icon("notes")} 返回笔记</button>
          </div>`
    }`;
}

function renderNoteDetail() {
  const note = getNote(state.activeNoteId);
  if (!note || note.deleted) {
    state.view = "notes";
    renderView();
    return;
  }

  const meta = getTypeMeta(note.type);
  const related = getActiveNotes()
    .filter((candidate) => candidate.id !== note.id && candidate.tags.some((tag) => note.tags.includes(tag)))
    .slice(0, 3);
  const sourceLink = note.source?.url
    ? `<a class="source-link" href="${escapeAttr(note.source.url)}" target="_blank" rel="noreferrer">
        ${icon("external")} 打开原始网页
      </a>`
    : "";
  const attachmentLink = note.attachmentId
    ? `<button class="source-link source-file-button" type="button" data-action="download-attachment"
        data-id="${escapeAttr(note.attachmentId)}" data-name="${escapeAttr(note.attachmentName || note.source?.label || "附件")}">
        ${icon("download")} 下载原始文件
      </button>`
    : "";

  $("#appView").innerHTML = `
    <article class="note-detail-page">
      <div class="detail-toolbar">
        <button class="back-btn" data-action="detail-back">${icon("chevron-left")} 返回</button>
        <span class="toolbar-separator"></span>
        <span class="section-subline">自动保存于 ${formatRelative(note.updatedAt)}</span>
        <div class="toolbar-actions">
          <button class="toolbar-btn ${note.favorite ? "active" : ""}" data-action="toggle-favorite-detail">
            ${icon("star")} <span>${note.favorite ? "已收藏" : "收藏"}</span>
          </button>
          <button class="toolbar-btn" data-action="copy-note">${icon("copy")} <span>复制</span></button>
          <button class="toolbar-btn" data-action="export-note">${icon("download")} <span>导出</span></button>
          <button class="toolbar-btn" data-action="delete-note">${icon("trash")} <span>删除</span></button>
        </div>
      </div>

      <div class="detail-layout">
        <div class="editor-doc">
          <div class="editor-kicker">
            <span class="source-badge" data-type="${escapeAttr(note.type)}">${icon(meta.icon)} ${meta.label}</span>
            <time>${formatFullDate(note.createdAt)}</time>
          </div>
          <textarea class="editor-title ${note.title.length > 16 ? "long-title" : ""}" id="editorTitle" rows="1" aria-label="笔记标题" spellcheck="false">${escapeHtml(note.title)}</textarea>
          <p class="editor-subtitle">${escapeHtml(note.subtitle || "")}</p>
          <div class="editor-rule"></div>

          <div class="format-toolbar">
            <button class="format-btn" data-format="bold" title="加粗">${icon("bold")}</button>
            <button class="format-btn" data-format="italic" title="斜体">${icon("italic")}</button>
            <span class="format-divider"></span>
            <button class="format-btn" data-format="h2" title="二级标题">H2</button>
            <button class="format-btn" data-format="insertUnorderedList" title="项目符号">${icon("list-ul")}</button>
            <button class="format-btn" data-format="formatBlock:blockquote" title="引用">${icon("quote")}</button>
            <button class="format-ai" data-action="open-ai">${icon("sparkles")} 问问拾光</button>
          </div>

          ${
            note.summary
              ? `<section class="ai-summary-block">
                  <div class="ai-summary-head">${icon("sparkles")} AI 摘要 <span>本地智能归纳</span></div>
                  <p>${escapeHtml(note.summary)}</p>
                </section>`
              : ""
          }

          ${
            note.imageData
              ? `<figure class="editor-image-preview"><img src="${escapeAttr(note.imageData)}" alt="${escapeAttr(note.title)}" /></figure>`
              : ""
          }

          <div class="note-content" id="noteContent" contenteditable="true" spellcheck="true">${note.content || "<p>从这里开始记录…</p>"}</div>
        </div>

        <aside class="detail-aside">
          <section class="aside-section">
            <h4>来源</h4>
            <div class="source-info">
              <span class="source-info-icon">${icon(meta.icon)}</span>
              <span class="source-info-copy">
                <strong>${escapeHtml(note.source?.label || "拾光笔记")}</strong>
                <span>${escapeHtml(note.source?.detail || meta.label)}</span>
              </span>
            </div>
            ${sourceLink}
            ${attachmentLink}
          </section>

          <section class="aside-section">
            <h4>分区标签</h4>
            <div class="tag-list-editable">
              ${note.tags
                .map(
                  (tag) => `<span><i class="tag-dot" style="--tag-color:${escapeAttr(getTagColor(tag))}"></i>${escapeHtml(tag)}
                    <button data-action="remove-note-tag" data-tag="${escapeAttr(tag)}" aria-label="移除标签">${icon("x")}</button></span>`,
                )
                .join("")}
              <button class="add-tag-btn" data-action="add-note-tag">${icon("plus")} 添加</button>
            </div>
          </section>

          ${
            note.keyPoints?.length
              ? `<section class="aside-section">
                  <h4>关键观点</h4>
                  <ul class="key-points">
                    ${note.keyPoints.slice(0, 4).map((point) => `<li>${escapeHtml(point)}</li>`).join("")}
                  </ul>
                </section>`
              : ""
          }

          ${
            related.length
              ? `<section class="aside-section">
                  <h4>相关笔记</h4>
                  ${related
                    .map(
                      (item) => `<button class="related-note" data-note-id="${escapeAttr(item.id)}">
                        ${icon("notes")}<span>${escapeHtml(truncate(item.title, 25))}</span>
                      </button>`,
                    )
                    .join("")}
                </section>`
              : ""
          }
        </aside>
      </div>
    </article>`;
  window.requestAnimationFrame(resizeEditorTitle);
}

function renderSidebarTags() {
  const activeNotes = getActiveNotes();
  $("#tagNav").innerHTML = state.tags
    .map((tag) => {
      const count = activeNotes.filter((note) => note.tags.includes(tag.name)).length;
      return `<button class="tag-nav-item ${state.currentTag === tag.name ? "active" : ""}" data-tag="${escapeAttr(tag.name)}">
        <span class="tag-dot" style="--tag-color:${escapeAttr(tag.color)}"></span>
        <span>${escapeHtml(tag.name)}</span>
        <small>${count}</small>
      </button>`;
    })
    .join("");
}

function updateSidebarStats() {
  const active = getActiveNotes();
  $("#allNotesCount").textContent = active.length;
  $("#storageText").textContent = `${active.length} 条笔记 · ${state.tags.length} 个分区`;
  $("#storageBar").style.width = `${Math.min(96, Math.max(12, active.length * 1.3))}%`;
}

function setTopbar(eyebrow, title) {
  $("#pageEyebrow").textContent = eyebrow;
  $("#pageTitle").textContent = title;
}

function syncNavigation(view) {
  const activeView = view === "detail" ? "notes" : view;
  $$(".nav-item").forEach((item) => {
    item.classList.toggle("active", item.dataset.view === activeView);
  });
  $$(".tag-nav-item").forEach((item) => {
    item.classList.toggle("active", view === "tag" && item.dataset.tag === state.currentTag);
  });
}

function renderView(options = {}) {
  const focusedLibrarySearch = document.activeElement?.id === "librarySearchInput";
  const originalValue = state.libraryQuery;
  updateSidebarStats();
  renderSidebarTags();
  syncNavigation(state.view);

  switch (state.view) {
    case "dashboard":
      setTopbar("工作台", `${getGreeting()}，同学`);
      renderDashboard();
      break;
    case "notes":
      setTopbar("知识库", "全部笔记");
      renderLibrary("notes");
      break;
    case "favorites":
      setTopbar("知识库", "我的收藏");
      renderLibrary("favorites");
      break;
    case "recent":
      setTopbar("知识库", "最近浏览");
      renderLibrary("recent");
      break;
    case "tag":
      setTopbar("知识分区", state.currentTag || "分区笔记");
      renderLibrary("tag");
      break;
    case "sources":
      setTopbar("资料管理", "来源库");
      renderSources();
      break;
    case "trash":
      setTopbar("资料管理", "废纸篓");
      renderTrash();
      break;
    case "detail": {
      const note = getNote(state.activeNoteId);
      setTopbar("笔记详情", note ? truncate(note.title, 26) : "笔记");
      renderNoteDetail();
      break;
    }
    default:
      state.view = "dashboard";
      renderView();
      return;
  }

  if ((focusedLibrarySearch || options.focusLibrary) && $("#librarySearchInput")) {
    const input = $("#librarySearchInput");
    input.focus();
    input.setSelectionRange(originalValue.length, originalValue.length);
  }
}

function setView(view, options = {}) {
  state.view = view;
  state.libraryQuery = "";
  state.libraryFilter = "all";
  state.activeNoteId = null;
  if (view !== "tag") state.currentTag = null;
  history.replaceState(null, "", `#${view}`);
  closeSidebar();
  renderView(options);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openNote(noteId) {
  const note = getNote(noteId);
  if (!note || note.deleted) return;
  if (state.view !== "detail") state.returnView = state.view;
  note.views = (note.views || 0) + 1;
  state.reviewed = [noteId, ...state.reviewed.filter((id) => id !== noteId)].slice(0, 18);
  state.activeNoteId = noteId;
  state.view = "detail";
  history.replaceState(null, "", `#note=${encodeURIComponent(noteId)}`);
  persist();
  renderView();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast ${type === "error" ? "error" : ""}`;
  toast.innerHTML = `${icon(type === "error" ? "info" : "check-circle")}<span>${escapeHtml(message)}</span>`;
  $("#toastStack").appendChild(toast);
  window.setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(6px)";
    window.setTimeout(() => toast.remove(), 220);
  }, 2800);
}

function openDialog(id) {
  const dialog = document.getElementById(id);
  if (!dialog) return;
  dialog.classList.add("open");
  dialog.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  const focusTarget =
    dialog.querySelector("input:not([type='file']), textarea") ||
    dialog.querySelector(".dropzone") ||
    dialog.querySelector("button");
  window.setTimeout(() => focusTarget?.focus(), 120);
}

function closeDialog(id) {
  const dialog = document.getElementById(id);
  if (!dialog) return;
  dialog.classList.remove("open");
  dialog.setAttribute("aria-hidden", "true");
  if (!$$(".dialog-backdrop.open").length && !$("#searchLayer").classList.contains("open")) {
    document.body.style.overflow = "";
  }
}

function closeSidebar() {
  $("#sidebar").classList.remove("open");
  $("#mobileScrim").classList.remove("open");
}

function openImport(tab = "file") {
  state.pendingFiles = [];
  renderSelectedFiles();
  switchImportTab(tab);
  openDialog("importDialog");
}

function switchImportTab(tab) {
  state.importTab = tab;
  $$(".import-tab").forEach((button) => {
    button.classList.toggle("active", button.dataset.importTab === tab);
  });
  $$(".import-panel").forEach((panel) => panel.classList.remove("active"));
  const panelId = {
    file: "importPanelFile",
    link: "importPanelLink",
    text: "importPanelText",
  }[tab];
  $(`#${panelId}`)?.classList.add("active");
}

function openNewNoteDialog() {
  $("#newNoteTitleInput").value = "";
  state.newTemplate = "blank";
  $$(".template-grid > button").forEach((button) => {
    button.classList.toggle("selected", button.dataset.template === "blank");
  });
  openDialog("newNoteDialog");
}

function getTemplateContent(template, title) {
  const safeTitle = escapeHtml(title);
  const templates = {
    blank: `<p>从这里开始记录。写下一个问题、一个判断，或者一段还没想清楚的灵感。</p><h2>我的想法</h2><p></p>`,
    meeting: `<h2>会议目标</h2><p>这次讨论希望解决什么问题？</p><h2>关键结论</h2><ul><li></li></ul><h2>行动项</h2><ul><li>负责人 / 截止时间 / 下一步</li></ul>`,
    reading: `<h2>核心观点</h2><p>这份内容最想解决的问题是什么？</p><h2>值得记住的句子</h2><blockquote></blockquote><h2>我的启发</h2><p>它如何改变我的理解或行动？</p>`,
    idea: `<h2>灵感</h2><p>一句话描述这个想法。</p><h2>为什么现在值得做</h2><p></p><h2>可以怎么验证</h2><ul><li>最小验证动作</li></ul>`,
  };
  return templates[template]?.replaceAll("</h2>", "</h2>") || templates.blank || safeTitle;
}

function createBlankNote() {
  const title = $("#newNoteTitleInput").value.trim() || "未命名笔记";
  const template = state.newTemplate || "blank";
  const now = new Date().toISOString();
  const note = {
    id: uid("note"),
    title,
    subtitle: "一条刚刚开始的笔记。",
    summary: "",
    keyPoints: [],
    outline: [],
    content: getTemplateContent(template, title),
    tags: [],
    type: "note",
    source: { label: title, detail: "手写笔记 · 拾光", url: "" },
    favorite: false,
    deleted: false,
    views: 0,
    createdAt: now,
    updatedAt: now,
  };
  state.notes.unshift(note);
  persist();
  closeDialog("newNoteDialog");
  state.returnView = "notes";
  state.view = "detail";
  state.activeNoteId = note.id;
  history.replaceState(null, "", `#note=${encodeURIComponent(note.id)}`);
  renderView();
  window.setTimeout(() => {
    const titleInput = $("#editorTitle");
    titleInput?.focus();
    titleInput?.select();
  }, 120);
  showToast("新笔记已创建");
}

function createTag(name) {
  const cleanName = name.trim();
  if (!cleanName) {
    showToast("请先输入分区名称", "error");
    return false;
  }
  if (state.tags.some((tag) => tag.name.toLowerCase() === cleanName.toLowerCase())) {
    showToast("这个分区已经存在", "error");
    return false;
  }
  state.tags.push({
    name: cleanName,
    color: TAG_COLORS[state.tags.length % TAG_COLORS.length],
  });
  persist();
  renderSidebarTags();
  return true;
}

function withTag(note, tag) {
  if (!state.tags.some((item) => item.name === tag)) {
    state.tags.push({ name: tag, color: TAG_COLORS[state.tags.length % TAG_COLORS.length] });
  }
  if (!note.tags.includes(tag)) note.tags.push(tag);
}

function fileExtension(filename) {
  return filename.split(".").pop()?.toLowerCase() || "";
}

function addPendingFiles(fileList) {
  const newFiles = [...fileList];
  for (const file of newFiles) {
    const ext = fileExtension(file.name);
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      showToast(`暂不支持 ${ext ? `.${ext}` : "该类型"} 文件`, "error");
      continue;
    }
    if (file.size > MAX_FILE_SIZE) {
      showToast(`${file.name} 超过 30 MB 限制`, "error");
      continue;
    }
    const duplicate = state.pendingFiles.some(
      (item) => item.name === file.name && item.size === file.size,
    );
    if (!duplicate) state.pendingFiles.push(file);
  }
  renderSelectedFiles();
}

function renderSelectedFiles() {
  const container = $("#selectedFiles");
  if (!container) return;
  container.innerHTML = state.pendingFiles
    .map((file, index) => {
      const ext = fileExtension(file.name);
      const iconName = ["png", "jpg", "jpeg", "webp"].includes(ext)
        ? "image"
        : ext === "pptx"
          ? "presentation"
          : ext === "pdf"
            ? "file"
            : "file-text";
      return `<div class="selected-file">
        <span class="selected-file-icon">${icon(iconName)}</span>
        <span class="selected-file-copy">
          <strong>${escapeHtml(file.name)}</strong>
          <small>${formatFileSize(file.size)} · 等待智能整理</small>
        </span>
        <button type="button" data-remove-file="${index}" aria-label="移除文件">${icon("x")}</button>
      </div>`;
    })
    .join("");
}

async function readZipEntries(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let eocd = -1;
  const minOffset = Math.max(0, bytes.length - 65557);

  for (let offset = bytes.length - 22; offset >= minOffset; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error("未找到 ZIP 目录");

  const entryCount = view.getUint16(eocd + 10, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder("utf-8");
  const entries = new Map();
  let offset = centralOffset;

  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.slice(offset + 46, offset + 46 + nameLength));
    entries.set(name, { method, compressedSize, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }

  return { bytes, view, entries };
}

async function readZipFile(zip, name) {
  const entry = zip.entries.get(name);
  if (!entry) return "";
  const local = entry.localOffset;
  if (zip.view.getUint32(local, true) !== 0x04034b50) {
    throw new Error("文件条目损坏");
  }
  const nameLength = zip.view.getUint16(local + 26, true);
  const extraLength = zip.view.getUint16(local + 28, true);
  const dataStart = local + 30 + nameLength + extraLength;
  const compressed = zip.bytes.slice(dataStart, dataStart + entry.compressedSize);

  if (entry.method === 0) {
    return new TextDecoder("utf-8").decode(compressed);
  }

  if (entry.method === 8 && typeof DecompressionStream !== "undefined") {
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    const decompressed = await new Response(stream).arrayBuffer();
    return new TextDecoder("utf-8").decode(decompressed);
  }

  throw new Error("当前浏览器无法解压此文件");
}

function decodeXmlEntities(value) {
  return value
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'");
}

function extractParagraphsFromXml(xml) {
  return xml
    .split(/<\/(?:w|a):p>/i)
    .map((block) =>
      [...block.matchAll(/<(?:w|a):t(?:\s[^>]*)?>([\s\S]*?)<\/(?:w|a):t>/gi)]
        .map((match) => decodeXmlEntities(match[1]))
        .join("")
        .trim(),
    )
    .filter(Boolean);
}

async function extractOfficeText(file, extension) {
  const zip = await readZipEntries(await file.arrayBuffer());

  if (extension === "docx") {
    const xml = await readZipFile(zip, "word/document.xml");
    const paragraphs = extractParagraphsFromXml(xml);
    if (!paragraphs.length) throw new Error("Word 文档中没有可读取的文字");
    return { text: paragraphs.join("\n\n"), slides: [] };
  }

  const slideNames = [...zip.entries.keys()]
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const aNumber = Number(a.match(/(\d+)\.xml$/)?.[1] || 0);
      const bNumber = Number(b.match(/(\d+)\.xml$/)?.[1] || 0);
      return aNumber - bNumber;
    });

  const slides = [];
  for (let index = 0; index < slideNames.length; index += 1) {
    const xml = await readZipFile(zip, slideNames[index]);
    const paragraphs = extractParagraphsFromXml(xml);
    if (paragraphs.length) {
      slides.push({ page: index + 1, text: paragraphs.join("\n") });
    }
  }
  if (!slides.length) throw new Error("PPT 中没有可读取的文字");
  return {
    text: slides.map((slide) => `第 ${slide.page} 页\n${slide.text}`).join("\n\n"),
    slides,
  };
}

function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const maxSide = 1200;
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(objectUrl);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("图片读取失败"));
    };
    image.src = objectUrl;
  });
}

async function extractFileData(file) {
  const ext = fileExtension(file.name);
  const baseName = file.name.replace(/\.[^.]+$/, "");

  if (["txt", "md"].includes(ext)) {
    return {
      text: await file.text(),
      title: baseName,
      type: "text",
      detail: `${ext.toUpperCase()} 文本 · ${formatFileSize(file.size)}`,
      slides: [],
    };
  }

  if (ext === "docx") {
    const parsed = await extractOfficeText(file, ext);
    return {
      ...parsed,
      title: baseName,
      type: "docx",
      detail: `Word 文档 · ${formatFileSize(file.size)}`,
    };
  }

  if (ext === "pptx") {
    const parsed = await extractOfficeText(file, ext);
    return {
      ...parsed,
      title: baseName,
      type: "pptx",
      detail: `PPT 演示 · ${parsed.slides.length} 页 · ${formatFileSize(file.size)}`,
    };
  }

  if (["png", "jpg", "jpeg", "webp"].includes(ext)) {
    const imageData = await resizeImage(file);
    return {
      text: "",
      title: baseName.replaceAll("_", " ").replaceAll("-", " "),
      type: "image",
      detail: `图片资料 · ${formatFileSize(file.size)}`,
      imageData,
      slides: [],
    };
  }

  return {
    text: "",
    title: baseName,
    type: "pdf",
    detail: `PDF 文档 · ${formatFileSize(file.size)}`,
    slides: [],
  };
}

function normalizeWhitespace(text) {
  return String(text)
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function splitSentences(text) {
  const normalized = normalizeWhitespace(text);
  const joined = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ");

  return joined
    .split(/(?<=[。！？!?；;])\s*|(?<=\.)\s+(?=[A-Z0-9])/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 8);
}

function collectTerms(text) {
  const lower = text.toLowerCase();
  const counts = new Map();
  const stopWords = new Set([
    "这个",
    "那个",
    "我们",
    "你们",
    "他们",
    "以及",
    "可以",
    "一个",
    "一种",
    "如何",
    "不是",
    "就是",
    "还是",
    "已经",
    "需要",
    "通过",
    "进行",
    "对于",
    "没有",
    "因为",
    "所以",
    "但是",
    "如果",
    "可能",
    "更加",
    "非常",
    "这些",
    "那些",
    "什么",
    "时候",
    "内容",
    "问题",
    "方式",
    "相关",
    "同时",
    "而且",
    "其中",
    "能够",
    "用户",
  ]);

  const addTerm = (term, weight = 1) => {
    const clean = term.trim().toLowerCase();
    if (clean.length < 2 || stopWords.has(clean)) return;
    counts.set(clean, (counts.get(clean) || 0) + weight);
  };

  for (const word of lower.match(/[a-z][a-z0-9-]{2,}/g) || []) {
    if (!["the", "and", "for", "with", "that", "this", "from", "are", "you"].includes(word)) {
      addTerm(word);
    }
  }

  const chineseSegments = text.match(/[\u3400-\u9fff]+/g) || [];
  for (const segment of chineseSegments) {
    if (segment.length <= 8) addTerm(segment, 1.4);
    for (let size = 2; size <= 4; size += 1) {
      for (let index = 0; index <= segment.length - size; index += 1) {
        const gram = segment.slice(index, index + size);
        if (![...stopWords].some((word) => gram.includes(word) || word.includes(gram))) {
          addTerm(gram, size === 4 ? 1.15 : 1);
        }
      }
    }
  }

  return [...counts.entries()]
    .filter(([term]) => term.length >= 2)
    .sort((a, b) => b[1] - a[1]);
}

function deriveTitle(text, fallback = "") {
  const firstLine = normalizeWhitespace(text)
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean);
  if (firstLine && firstLine.length <= 68) return firstLine.replace(/^#+\s*/, "");
  const firstSentence = splitSentences(text)[0];
  if (firstSentence) return truncate(firstSentence.replace(/[。！？!?；;]$/, ""), 32);
  return fallback || "未命名笔记";
}

function analyzeText(rawText, fallbackTitle = "", suppliedTitle = "") {
  const text = normalizeWhitespace(rawText).slice(0, 60000);
  const sentences = splitSentences(text);
  const terms = collectTerms(text);
  const termWeights = new Map(terms.slice(0, 70));
  const title = suppliedTitle.trim() || deriveTitle(text, fallbackTitle);

  const scored = sentences.map((sentence, index) => {
    let score = 0;
    const lower = sentence.toLowerCase();
    for (const [term, weight] of termWeights) {
      if (lower.includes(term)) score += weight;
    }
    score += Math.max(0, 6 - index) * 0.65;
    if (sentence.length >= 18 && sentence.length <= 120) score += 1.4;
    if (sentence.length > 180) score -= 1.5;
    if (/[：:]$/.test(sentence)) score -= 1;
    return { sentence, index, score };
  });

  const selected = [...scored]
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(5, Math.max(2, Math.ceil(sentences.length * 0.25))))
    .sort((a, b) => a.index - b.index);

  const keyPoints = (selected.length ? selected : scored.slice(0, 3))
    .slice(0, 4)
    .map((item) => truncate(item.sentence, 92));

  let summary = selected
    .slice(0, 3)
    .map((item) => item.sentence)
    .join(" ")
    .trim();
  if (!summary) {
    summary = text
      ? `已整理 ${Math.max(1, Math.ceil(text.length / 180))} 段内容，主要围绕${terms
          .slice(0, 3)
          .map(([term]) => `「${term}」`)
          .join("、")}展开。`
      : "资料已保存。图片或 PDF 的文字内容需要在原文中补充，之后可再次智能整理。";
  }
  summary = truncate(summary, 260);

  const headerLines = normalizeWhitespace(rawText)
    .split("\n")
    .map((line) => line.replace(/^#+\s*/, "").trim())
    .filter(
      (line) =>
        line.length >= 3 &&
        line.length <= 34 &&
        !/[。！？!?；;]$/.test(line) &&
        !/^(第\s*\d+\s*页)$/.test(line),
    )
    .slice(0, 6);
  const outline = headerLines.length >= 2
    ? headerLines
    : keyPoints.slice(0, 4).map((point) => truncate(point, 22));

  const lowerText = `${title} ${text}`.toLowerCase();
  const tagScores = TAG_RULES.map((rule) => ({
    tag: rule.tag,
    score: rule.words.reduce((total, word) => total + (lowerText.split(word).length - 1), 0),
  })).sort((a, b) => b.score - a.score);
  const tags = tagScores
    .filter((item) => item.score > 0)
    .slice(0, 2)
    .map((item) => item.tag);
  if (!tags.length) tags.push("待整理");

  return {
    title,
    summary,
    keyPoints,
    outline,
    tags,
    terms: terms.slice(0, 10).map(([term]) => term),
    text,
  };
}

function buildGeneratedContent(analysis, options = {}) {
  const points = analysis.keyPoints
    .map((point) => `<li>${escapeHtml(point)}</li>`)
    .join("");
  const outline = analysis.outline
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");

  if (options.type === "image") {
    return `<h2>资料说明</h2>
      <p>图片已经保存到来源库。你可以结合图片内容补充关键信息，拾光会继续把描述整理成结构化笔记。</p>
      <h2>建议补充</h2>
      <ul>
        <li>这张图片中最重要的信息是什么？</li>
        <li>它与当前项目或学习主题有什么联系？</li>
        <li>下一步需要基于它采取什么行动？</li>
      </ul>`;
  }

  if (options.type === "pdf") {
    return `<h2>资料说明</h2>
      <p>PDF 文件已收录到来源库。当前浏览器可以直接保存文件与链接信息；如需全文智能摘要，可把可复制的文字粘贴到笔记正文中。</p>
      <h2>建议下一步</h2>
      <ul>
        <li>补充这份文档的主要用途。</li>
        <li>记录最需要关注的章节或页码。</li>
        <li>添加与当前项目相关的行动项。</li>
      </ul>`;
  }

  const sourceParagraphs = normalizeWhitespace(analysis.text)
    .split(/\n+/)
    .filter((line) => line.length > 20)
    .slice(0, 8);

  return `<h2>阅读摘要</h2>
    <p>${escapeHtml(analysis.summary)}</p>
    <h2>关键观点</h2>
    <ul>${points || "<li>导入内容后，可继续补充关键观点。</li>"}</ul>
    <h2>内容结构</h2>
    <ul>${outline || "<li>等待进一步整理。</li>"}</ul>
    ${
      sourceParagraphs.length
        ? `<h2>原文片段</h2>${sourceParagraphs
            .slice(0, 4)
            .map((paragraph) => `<p>${escapeHtml(truncate(paragraph, 240))}</p>`)
            .join("")}`
        : ""
    }
    <h2>我的下一步</h2>
    <ul>
      <li>用自己的话复述这份资料最能改变判断的一点。</li>
      <li>把它与已有笔记建立连接。</li>
      <li>明确一个可以立即执行的行动。</li>
    </ul>`;
}

function createImportedNote(analysis, options = {}) {
  const now = new Date().toISOString();
  const type = options.type || "text";
  const note = {
    id: uid("note"),
    title: analysis.title || "未命名资料",
    subtitle: options.subtitle || truncate(analysis.summary, 82),
    summary: analysis.summary,
    keyPoints: analysis.keyPoints,
    outline: analysis.outline,
    content: options.content || buildGeneratedContent(analysis, { type }),
    tags: analysis.tags || [],
    type,
    source: {
      label: options.sourceLabel || analysis.title || "导入资料",
      detail: options.sourceDetail || getTypeMeta(type).label,
      url: options.url || "",
    },
    imageData: options.imageData || "",
    attachmentId: options.attachmentId || "",
    attachmentName: options.attachmentName || "",
    rawText: analysis.text?.slice(0, 40000) || "",
    favorite: false,
    deleted: false,
    views: 0,
    createdAt: now,
    updatedAt: now,
  };
  note.tags.forEach((tag) => withTag(note, tag));
  state.notes.unshift(note);
  persist();
  return note;
}

function showProcessing(title = "正在理解资料", text = "提取内容并梳理结构…") {
  $("#processingTitle").textContent = title;
  $("#processingText").textContent = text;
  $("#processingBar").style.width = "8%";
  $("#step1").classList.remove("done");
  $("#step2").classList.remove("done");
  $("#step3").classList.remove("done");
  $("#processingOverlay").classList.add("open");
  $("#processingOverlay").setAttribute("aria-hidden", "false");
}

function updateProcessing(progress, stage) {
  $("#processingBar").style.width = `${progress}%`;
  if (stage >= 1) $("#step1").classList.add("done");
  if (stage >= 2) $("#step2").classList.add("done");
  if (stage >= 3) $("#step3").classList.add("done");
}

function hideProcessing() {
  $("#processingBar").style.width = "100%";
  window.setTimeout(() => {
    $("#processingOverlay").classList.remove("open");
    $("#processingOverlay").setAttribute("aria-hidden", "true");
  }, 260);
}

function delay(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function fetchWithTimeout(url, options = {}, timeout = 10000) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeout);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

function extractPageContent(html, sourceUrl) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  doc
    .querySelectorAll("script, style, noscript, svg, nav, footer, header, form, iframe")
    .forEach((node) => node.remove());

  const title =
    doc.querySelector('meta[property="og:title"]')?.content ||
    doc.querySelector('meta[name="twitter:title"]')?.content ||
    doc.querySelector("h1")?.textContent ||
    doc.querySelector("title")?.textContent ||
    "";
  const description =
    doc.querySelector('meta[name="description"]')?.content ||
    doc.querySelector('meta[property="og:description"]')?.content ||
    "";
  const main = doc.querySelector("article, main, [role='main']") || doc.body;
  const text = (main?.textContent || "")
    .replace(/\s+/g, " ")
    .replace(/([。！？!?])\s*/g, "$1\n")
    .trim();

  return {
    title: title.replace(/\s+/g, " ").trim(),
    description: description.replace(/\s+/g, " ").trim(),
    text,
    url: sourceUrl,
    fetched: text.length > 120,
  };
}

async function fetchUrlContent(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl.includes("://") ? rawUrl : `https://${rawUrl}`);
  } catch {
    throw new Error("链接格式不正确");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("只支持 http 或 https 链接");
  }

  const fallbackTitle = url.hostname.replace(/^www\./, "");
  try {
    const response = await fetchWithTimeout(url.href, {
      headers: { Accept: "text/html,application/xhtml+xml" },
    });
    if (response.ok) {
      const html = await response.text();
      const extracted = extractPageContent(html, url.href);
      if (extracted.text.length > 120) return extracted;
    }
  } catch {
    // CORS or network restrictions are expected for some sites.
  }

  try {
    const readerUrl = `https://r.jina.ai/${url.href}`;
    const response = await fetchWithTimeout(readerUrl, {}, 9000);
    if (response.ok) {
      const markdown = await response.text();
      if (markdown.length > 120) {
        const titleMatch = markdown.match(/^Title:\s*(.+)$/im);
        const content = markdown
          .replace(/^Title:.*$/im, "")
          .replace(/^URL Source:.*$/im, "")
          .replace(/^Markdown Content:\s*/im, "")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
        return {
          title: titleMatch?.[1]?.trim() || fallbackTitle,
          description: truncate(content, 90),
          text: content,
          url: url.href,
          fetched: true,
        };
      }
    }
  } catch {
    // The note can still be saved with its title, link and source metadata.
  }

  const sampleContent = {
    "nngroup.com": {
      title: "AI 产品设计：从工具到伙伴",
      description: "从人与 AI 的协作边界出发，重新理解智能产品中的信任、控制和流程设计。",
      text: "AI 产品不应只在界面中加入聊天入口，而应重新设计人与系统的协作关系。系统可以主动理解上下文，帮助用户降低表达成本，同时保持过程可见。用户需要能够预测、暂停、修改和撤销自动操作。高风险决定始终由用户确认。信任来自稳定的反馈，而不是更像人的语言。设计团队应优先关注高频任务中的微小阻力，通过渐进式主动建立可靠体验。",
    },
    "microsoft.com": {
      title: "未来工作的三个趋势",
      description: "人工智能正在改变工作节奏、协作方式与组织对员工能力的要求。",
      text: "未来工作的变化不只来自工具效率，还来自协作方式和组织边界。员工需要更频繁地与智能系统共同完成任务，管理者需要重新定义产出与过程。高质量的人机协作依赖清晰的任务分工、可追溯的信息来源，以及员工对新工具的学习时间。组织应减少无意义的流程，让人把注意力放在判断、创造和关系建立上。",
    },
  };
  const matchedKey = Object.keys(sampleContent).find((key) => url.hostname.includes(key));
  if (matchedKey) {
    return {
      ...sampleContent[matchedKey],
      url: url.href,
      fetched: false,
    };
  }

  return {
    title: fallbackTitle,
    description: "网页已保存到来源库。受网站访问限制，正文暂时无法读取。",
    text: "",
    url: url.href,
    fetched: false,
  };
}

async function runImport() {
  const runButton = $("#runImportBtn");
  if (runButton.disabled) return;

  if (state.importTab === "file" && !state.pendingFiles.length) {
    showToast("请先选择要导入的文件", "error");
    return;
  }
  if (state.importTab === "link" && !$("#linkInput").value.trim()) {
    showToast("请先粘贴网页链接", "error");
    $("#linkInput").focus();
    return;
  }
  if (state.importTab === "text" && !$("#textInput").value.trim()) {
    showToast("请先粘贴要整理的文字", "error");
    $("#textInput").focus();
    return;
  }

  const tab = state.importTab;
  const files = [...state.pendingFiles];
  const link = $("#linkInput").value.trim();
  const text = $("#textInput").value.trim();
  const textTitle = $("#textImportTitle").value.trim();
  const createdNotes = [];
  const warnings = [];

  runButton.disabled = true;
  closeDialog("importDialog");
  showProcessing(
    tab === "file" ? "正在理解你的资料" : tab === "link" ? "正在读取网页内容" : "正在提炼文字重点",
  );
  updateProcessing(18, 1);

  try {
    if (tab === "file") {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        const attachmentId = uid("file");
        let attachmentStored = false;
        try {
          await storeAttachment(attachmentId, file);
          attachmentStored = true;
        } catch {
          warnings.push(`${file.name} 已整理，但原始文件未能保存`);
        }
        $("#processingText").textContent = `正在处理 ${file.name}（${index + 1}/${files.length}）…`;
        updateProcessing(18 + Math.round((index / files.length) * 45), 1);
        let parsed;
        let extractionFailed = false;
        try {
          parsed = await extractFileData(file);
        } catch (error) {
          extractionFailed = true;
          parsed = {
            text: "",
            title: file.name.replace(/\.[^.]+$/, ""),
            type: fileExtension(file.name) === "pptx" ? "pptx" : fileExtension(file.name) === "docx" ? "docx" : "pdf",
            detail: `${fileExtension(file.name).toUpperCase()} 文件 · ${formatFileSize(file.size)}`,
            slides: [],
          };
          warnings.push(`${file.name} 的正文读取失败，已保存文件信息`);
        }

        updateProcessing(58 + Math.round((index / files.length) * 20), 2);
        const fallbackText =
          parsed.text ||
          (parsed.type === "image"
            ? ""
            : `文件「${file.name}」已保存到来源库。${extractionFailed ? "当前浏览器未能提取正文。" : "没有发现可读取的文字内容。"}请打开原始文件补充重要信息。`);
        const analysis = analyzeText(fallbackText, parsed.title, parsed.title);
        const note = createImportedNote(analysis, {
          type: parsed.type,
          subtitle:
            parsed.type === "image"
              ? "图片已保存。补充描述后，拾光可以继续帮你整理。"
              : parsed.type === "pdf" && !parsed.text
                ? "PDF 已收录到来源库，可补充正文后继续智能整理。"
                : truncate(analysis.summary, 82),
          sourceLabel: file.name,
          sourceDetail: parsed.detail,
          imageData: parsed.imageData,
          attachmentId: attachmentStored ? attachmentId : "",
          attachmentName: attachmentStored ? file.name : "",
        });
        createdNotes.push(note);
      }
    } else if (tab === "link") {
      $("#processingText").textContent = "正在提取标题、正文和关键观点…";
      const page = await fetchUrlContent(link);
      if (!page.fetched) {
        warnings.push(page.text ? "网页正文读取不完整，已结合可得信息整理" : "网站限制了正文读取，已为你保存链接");
      }
      updateProcessing(68, 2);
      const fallbackText =
        page.text ||
        `${page.title}。这是一个已保存的网页来源。${page.description || ""} 打开原文后可以继续补充和整理。`;
      const analysis = analyzeText(fallbackText, page.title, page.title);
      const note = createImportedNote(analysis, {
        type: "link",
        subtitle: page.description || truncate(analysis.summary, 82),
        sourceLabel: page.title || new URL(page.url).hostname,
        sourceDetail: `${new URL(page.url).hostname.replace(/^www\./, "")} · 网页收藏`,
        url: page.url,
        content: page.fetched
          ? buildGeneratedContent(analysis, { type: "link" })
          : `<h2>链接已保存</h2>
              <p>${escapeHtml(page.description || "受网站访问限制，正文暂时无法读取。")}</p>
              <p>你仍然可以从右侧来源卡片打开原始网页，或把正文粘贴到这条笔记中继续整理。</p>
              <h2>为什么值得保存</h2>
              <p></p>
              <h2>下一步</h2>
              <ul><li>打开原文，补充关键观点</li><li>添加标签，方便之后再次找到</li></ul>`.replace(
              '<p>你仍然可以从右侧来源卡片打开原始网页，或把正文粘贴到这条笔记中继续整理。</p>',
              `<p>你仍然可以从右侧来源卡片打开原始网页，或把正文粘贴到这条笔记中继续整理。</p>`,
            ),
      });
      createdNotes.push(note);
    } else {
      $("#processingText").textContent = "正在提炼摘要、关键观点和内容结构…";
      await delay(280);
      updateProcessing(62, 2);
      const analysis = analyzeText(text, textTitle || "随手记", textTitle);
      const note = createImportedNote(analysis, {
        type: "text",
        sourceLabel: textTitle || "粘贴文字",
        sourceDetail: `文本导入 · ${text.length} 字`,
      });
      createdNotes.push(note);
    }

    updateProcessing(91, 3);
    await delay(480);
    hideProcessing();

    $("#fileInput").value = "";
    $("#linkInput").value = "";
    $("#textInput").value = "";
    $("#textImportTitle").value = "";
    state.pendingFiles = [];
    renderSelectedFiles();

    if (warnings.length) showToast(warnings[0], "error");
    if (createdNotes.length) {
      showToast(
        createdNotes.length > 1
          ? `${createdNotes.length} 份资料已整理并保存`
          : "资料已整理成笔记",
      );
      setView("notes");
      openNote(createdNotes[0].id);
    }
  } catch (error) {
    hideProcessing();
    console.error(error);
    showToast(error.message || "导入失败，请稍后重试", "error");
  } finally {
    runButton.disabled = false;
  }
}

function toggleFavorite(noteId) {
  const note = getNote(noteId);
  if (!note) return;
  note.favorite = !note.favorite;
  persist();
  showToast(note.favorite ? "已加入收藏" : "已取消收藏");
  renderView();
}

function requestConfirmation({
  title,
  copy,
  okText = "确认",
  cancelText = "取消",
  danger = true,
}) {
  return new Promise((resolve) => {
    const fragment = $("#confirmTemplate").content.cloneNode(true);
    const layer = fragment.querySelector(".confirm-layer");
    const dialog = layer.querySelector(".dialog");
    layer.querySelector(".confirm-title").textContent = title;
    layer.querySelector(".confirm-copy").textContent = copy;
    const iconElement = layer.querySelector(".confirm-icon");
    iconElement.innerHTML = icon(danger ? "trash" : "info");
    if (!danger) {
      iconElement.style.background = "var(--green-soft)";
      iconElement.style.color = "var(--green)";
    }
    const cancel = layer.querySelector('[data-confirm="cancel"]');
    const confirm = layer.querySelector('[data-confirm="ok"]');
    cancel.textContent = cancelText;
    confirm.textContent = okText;
    confirm.classList.toggle("btn-danger", danger);
    confirm.classList.toggle("btn-primary", !danger);

    const close = (result) => {
      layer.classList.remove("open");
      window.setTimeout(() => layer.remove(), 190);
      document.body.style.overflow = "";
      resolve(result);
    };
    cancel.addEventListener("click", () => close(false));
    confirm.addEventListener("click", () => close(true));
    layer.addEventListener("click", (event) => {
      if (event.target === layer) close(false);
    });

    document.body.appendChild(layer);
    document.body.style.overflow = "hidden";
    window.requestAnimationFrame(() => {
      layer.classList.add("open");
      confirm.focus();
    });
  });
}

async function deleteNote(noteId) {
  const note = getNote(noteId);
  if (!note) return;
  const confirmed = await requestConfirmation({
    title: "移到废纸篓？",
    copy: "笔记会保留在废纸篓中，你可以随时恢复。",
    okText: "移到废纸篓",
  });
  if (!confirmed) return;
  note.deleted = true;
  note.deletedAt = new Date().toISOString();
  note.updatedAt = note.deletedAt;
  persist();
  if (state.view === "detail") {
    setView(state.returnView || "notes");
  } else {
    renderView();
  }
  showToast("已移到废纸篓");
}

async function restoreNote(noteId) {
  const note = getNote(noteId);
  if (!note) return;
  note.deleted = false;
  delete note.deletedAt;
  note.updatedAt = new Date().toISOString();
  persist();
  renderView();
  showToast("笔记已恢复");
}

async function deleteForever(noteId) {
  const note = getNote(noteId);
  if (!note) return;
  const confirmed = await requestConfirmation({
    title: "永久删除这条笔记？",
    copy: "此操作无法撤销，笔记、摘要和来源信息都会被移除。",
    okText: "永久删除",
  });
  if (!confirmed) return;
  await deleteAttachment(note.attachmentId);
  state.notes = state.notes.filter((item) => item.id !== noteId);
  state.reviewed = state.reviewed.filter((id) => id !== noteId);
  persist();
  renderView();
  showToast("笔记已永久删除");
}

async function emptyTrash() {
  const count = state.notes.filter((note) => note.deleted).length;
  if (!count) return;
  const confirmed = await requestConfirmation({
    title: "清空废纸篓？",
    copy: `${count} 条笔记将被永久删除，此操作无法撤销。`,
    okText: "全部删除",
  });
  if (!confirmed) return;
  const deletedAttachments = state.notes
    .filter((note) => note.deleted)
    .map((note) => note.attachmentId)
    .filter(Boolean);
  await Promise.all(deletedAttachments.map(deleteAttachment));
  state.notes = state.notes.filter((note) => !note.deleted);
  persist();
  renderView();
  showToast("废纸篓已清空");
}

function htmlToMarkdown(html) {
  const container = document.createElement("div");
  container.innerHTML = html;
  $$("h2", container).forEach((heading) => {
    heading.replaceWith(document.createTextNode(`\n\n## ${heading.textContent}\n\n`));
  });
  $$("h3", container).forEach((heading) => {
    heading.replaceWith(document.createTextNode(`\n\n### ${heading.textContent}\n\n`));
  });
  $$("blockquote", container).forEach((quote) => {
    quote.replaceWith(document.createTextNode(`\n\n> ${quote.textContent.trim()}\n\n`));
  });
  $$("li", container).forEach((item) => {
    item.replaceWith(document.createTextNode(`\n- ${item.textContent.trim()}`));
  });
  $$("br", container).forEach((br) => br.replaceWith(document.createTextNode("\n")));
  $$("p, div", container).forEach((block) => {
    block.append(document.createTextNode("\n"));
  });
  return container.textContent.replace(/\n{3,}/g, "\n\n").trim();
}

function noteToMarkdown(note) {
  return [
    `# ${note.title}`,
    note.subtitle || "",
    note.source?.url ? `来源：${note.source.url}` : `来源：${note.source?.label || "拾光笔记"}`,
    note.tags.length ? `标签：${note.tags.join("、")}` : "",
    note.summary ? `\n> **AI 摘要**\n>\n> ${note.summary}` : "",
    "\n---\n",
    htmlToMarkdown(note.content || ""),
  ]
    .filter(Boolean)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showToast("已复制到剪贴板");
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
    showToast("已复制到剪贴板");
  }
}

function exportNote() {
  const note = getNote(state.activeNoteId);
  if (!note) return;
  const blob = new Blob([noteToMarkdown(note)], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${note.title.replace(/[\\/:*?"<>|]/g, "_") || "拾光笔记"}.md`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Markdown 已导出");
}

function scheduleEditorSave() {
  const note = getNote(state.activeNoteId);
  if (!note) return;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    note.title = $("#editorTitle")?.value.trim() || "未命名笔记";
    note.content = $("#noteContent")?.innerHTML || "";
    note.updatedAt = new Date().toISOString();
    persist();
    setTopbar("笔记详情", truncate(note.title, 26));
    updateSidebarStats();
  }, 420);
}

function resizeEditorTitle() {
  const title = $("#editorTitle");
  if (!title) return;
  title.style.height = "auto";
  title.style.height = `${title.scrollHeight}px`;
}

function addTagToActiveNote() {
  const note = getNote(state.activeNoteId);
  if (!note) return;
  const value = window.prompt("添加分区标签", state.tags[0]?.name || "");
  const tag = value?.trim();
  if (!tag) return;
  withTag(note, tag);
  note.updatedAt = new Date().toISOString();
  persist();
  renderView();
  showToast("标签已添加");
}

function removeTagFromActiveNote(tag) {
  const note = getNote(state.activeNoteId);
  if (!note) return;
  note.tags = note.tags.filter((item) => item !== tag);
  note.updatedAt = new Date().toISOString();
  persist();
  renderView();
  showToast("标签已移除");
}

function applyEditorFormat(command) {
  const editor = $("#noteContent");
  if (!editor) return;
  editor.focus();
  if (command === "h2") {
    document.execCommand("formatBlock", false, "h2");
  } else if (command.startsWith("formatBlock:")) {
    document.execCommand("formatBlock", false, command.split(":")[1]);
  } else {
    document.execCommand(command, false, null);
  }
  scheduleEditorSave();
}

function openSearchLayer() {
  $("#searchLayer").classList.add("open");
  $("#searchLayer").setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  state.commandQuery = "";
  state.commandIndex = 0;
  $("#globalSearchInput").value = "";
  renderCommandResults("");
  window.setTimeout(() => $("#globalSearchInput").focus(), 80);
}

function closeSearchLayer() {
  $("#searchLayer").classList.remove("open");
  $("#searchLayer").setAttribute("aria-hidden", "true");
  if (!$$(".dialog-backdrop.open").length) document.body.style.overflow = "";
}

function getSearchResults(query) {
  const activeNotes = [...getActiveNotes()];
  const clean = query.trim().toLowerCase();
  if (!clean) {
    return state.reviewed
      .map(getNote)
      .filter((note) => note && !note.deleted)
      .slice(0, 6);
  }
  return activeNotes
    .map((note) => {
      const title = note.title.toLowerCase();
      const haystack = [
        note.title,
        note.subtitle,
        note.summary,
        note.tags.join(" "),
        note.source?.label,
        note.rawText,
        stripHtml(note.content),
      ]
        .join(" ")
        .toLowerCase();
      const score = (title.includes(clean) ? 8 : 0) + (haystack.includes(clean) ? 3 : 0);
      return { note, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || new Date(b.note.updatedAt) - new Date(a.note.updatedAt))
    .map((item) => item.note)
    .slice(0, 8);
}

function renderCommandResults(query) {
  state.commandQuery = query;
  state.commandResults = getSearchResults(query);
  state.commandIndex = Math.min(state.commandIndex, Math.max(0, state.commandResults.length - 1));
  const container = $("#commandResults");

  if (!state.commandResults.length) {
    container.innerHTML = `<div class="command-empty">
      <strong>没有找到“${escapeHtml(query)}”</strong><br />
      <span style="display:inline-block;margin-top:5px">换个关键词，或新建一条笔记。</span>
    </div>`;
    return;
  }

  container.innerHTML = `
    <div class="command-label">${query ? "搜索结果" : "最近打开"}</div>
    ${state.commandResults
      .map((note, index) => {
        const meta = getTypeMeta(note.type);
        return `<button class="command-result ${index === state.commandIndex ? "selected" : ""}" data-command-note="${escapeAttr(note.id)}">
          <span class="command-result-icon">${icon(meta.icon)}</span>
          <span class="command-result-copy">
            <strong>${escapeHtml(note.title)}</strong>
            <small>${escapeHtml(truncate(note.summary || note.subtitle || stripHtml(note.content), 68))}</small>
          </span>
          ${icon("arrow-right")}
        </button>`;
      })
      .join("")}`;
}

function moveCommandSelection(direction) {
  if (!state.commandResults.length) return;
  state.commandIndex =
    (state.commandIndex + direction + state.commandResults.length) % state.commandResults.length;
  $$(".command-result").forEach((item, index) => {
    item.classList.toggle("selected", index === state.commandIndex);
    if (index === state.commandIndex) item.scrollIntoView({ block: "nearest" });
  });
}

function openCommandResult() {
  const note = state.commandResults[state.commandIndex];
  if (!note) return;
  closeSearchLayer();
  openNote(note.id);
}

function renderAIWelcome() {
  const note = getNote(state.activeNoteId);
  $("#aiChat").innerHTML = `<div class="ai-welcome">
    <span class="mini-orb">${icon("sparkles")}</span>
    <h4>${note ? `正在阅读《${escapeHtml(truncate(note.title, 22))}》` : "把你的笔记变成思考伙伴"}</h4>
    <p>${
      note
        ? "我可以基于当前笔记做摘要、提取观点、整理大纲，或帮你寻找与已有知识之间的联系。"
        : "我可以帮你回顾、总结和连接笔记。所有理解都在当前浏览器中完成。"
    }</p>
  </div>`;
}

function openAIDrawer() {
  const drawer = $("#aiDrawer");
  drawer.classList.add("open");
  drawer.setAttribute("aria-hidden", "false");
  if (!state.aiMessages.length) renderAIWelcome();
  window.setTimeout(() => $("#aiInput").focus(), 180);
}

function closeAIDrawer() {
  $("#aiDrawer").classList.remove("open");
  $("#aiDrawer").setAttribute("aria-hidden", "true");
}

function appendAIMessage(role, text) {
  const message = document.createElement("div");
  message.className = `ai-message ${role}`;
  message.textContent = text;
  $("#aiChat").appendChild(message);
  $("#aiChat").scrollTop = $("#aiChat").scrollHeight;
  return message;
}

function generateLocalAnswer(prompt) {
  const current = getNote(state.activeNoteId) || getActiveNotes()[0];
  if (!current) {
    return "你的知识库里还没有笔记。先导入一份资料或新建手记，我就能基于内容帮你整理。";
  }
  const lower = prompt.toLowerCase();
  const heading = `基于《${current.title}》：`;

  if (/总结|摘要|概括/.test(prompt)) {
    return `${heading}\n\n${current.summary || truncate(stripHtml(current.content), 260)}\n\n${current.keyPoints
      ?.slice(0, 2)
      .map((point, index) => `${index + 1}. ${point}`)
      .join("\n") || ""}`;
  }

  if (/关键|观点|重点|要点/.test(prompt)) {
    return `${heading}\n\n${(current.keyPoints || [])
      .slice(0, 4)
      .map((point, index) => `${index + 1}. ${point}`)
      .join("\n") || truncate(stripHtml(current.content), 300)}`;
  }

  if (/大纲|结构|整理/.test(prompt)) {
    return `${heading}\n\n${(current.outline || [])
      .map((item, index) => `${index + 1}. ${item}`)
      .join("\n") || "可以直接在正文中使用 H2 标题分区，我会根据标题重新梳理结构。"}\n\n如果愿意，可以继续追问其中某一部分。`;
  }

  if (/行动|下一步|待办/.test(prompt)) {
    return `${heading}\n\n可以优先完成这三步：\n1. 用一句话写下这条笔记最重要的结论。\n2. 找出一个现有项目或问题，与它建立连接。\n3. 选择一个 30 分钟内可以验证的具体动作。`;
  }

  if (/标签|分类|分区/.test(prompt)) {
    return `${heading}\n\n当前标签：${current.tags.join("、") || "未分类"}。\n建议保留主题相关的 2–4 个标签，过多分类反而会增加之后查找的成本。`;
  }

  if (/相关|联系|连接|还有/.test(prompt)) {
    const terms = collectTerms(`${current.title} ${current.summary || ""}`)
      .slice(0, 5)
      .map(([term]) => term);
    const related = getActiveNotes()
      .filter((note) => note.id !== current.id)
      .map((note) => ({
        note,
        score: terms.reduce(
          (score, term) =>
            score +
            (`${note.title} ${note.summary} ${note.tags.join(" ")}`.toLowerCase().includes(term) ? 1 : 0),
          0,
        ),
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    if (!related.length) return "暂时没有找到明显相关的笔记。可以为当前内容添加更具体的标签，之后连接会更容易被识别。";
    return `与《${current.title}》可能相关的笔记：\n\n${related
      .map((item, index) => `${index + 1}. 《${item.note.title}》\n   ${truncate(item.note.subtitle || item.note.summary, 60)}`)
      .join("\n\n")}`;
  }

  const searchTerms = prompt
    .replace(/[，。？?！!：:、\s]/g, " ")
    .split(" ")
    .filter((word) => word.length >= 2);
  const matches = getActiveNotes()
    .filter((note) =>
      searchTerms.some((term) =>
        `${note.title} ${note.summary} ${note.tags.join(" ")} ${stripHtml(note.content)}`
          .toLowerCase()
          .includes(term.toLowerCase()),
      ),
    )
    .slice(0, 3);

  if (matches.length) {
    return `我在知识库中找到这些相关内容：\n\n${matches
      .map((note, index) => `${index + 1}. 《${note.title}》\n   ${truncate(note.summary || stripHtml(note.content), 75)}`)
      .join("\n\n")}\n\n你可以继续问一个更具体的问题，我会基于这些笔记梳理答案。`;
  }

  return `${heading}\n\n${current.summary || truncate(stripHtml(current.content), 260)}\n\n如果你想要更具体的回答，可以试着问“提取关键观点”“整理成大纲”或“找相关笔记”。`;
}

function sendAIMessage(text) {
  const clean = text.trim();
  if (!clean) return;
  appendAIMessage("user", clean);
  state.aiMessages.push({ role: "user", text: clean });
  $("#aiInput").value = "";
  $("#aiInput").style.height = "28px";

  const thinking = document.createElement("div");
  thinking.className = "ai-message assistant thinking";
  thinking.innerHTML = `<span>正在梳理</span><span class="thinking-dots"><i></i><i></i><i></i></span>`;
  $("#aiChat").appendChild(thinking);
  $("#aiChat").scrollTop = $("#aiChat").scrollHeight;

  window.setTimeout(() => {
    thinking.remove();
    const answer = generateLocalAnswer(clean);
    appendAIMessage("assistant", answer);
    state.aiMessages.push({ role: "assistant", text: answer });
  }, 620);
}

function resizeAITextarea() {
  const textarea = $("#aiInput");
  textarea.style.height = "28px";
  textarea.style.height = `${Math.min(110, textarea.scrollHeight)}px`;
}

function handleAction(action, element, event) {
  switch (action) {
    case "new-note":
      event.preventDefault();
      openNewNoteDialog();
      break;
    case "open-import":
      event.preventDefault();
      openImport("file");
      break;
    case "close-import":
      closeDialog("importDialog");
      break;
    case "run-import":
      event.preventDefault();
      runImport();
      break;
    case "close-new-note":
      closeDialog("newNoteDialog");
      break;
    case "create-note":
      event.preventDefault();
      createBlankNote();
      break;
    case "new-tag":
      event.preventDefault();
      $("#tagNameInput").value = "";
      openDialog("tagDialog");
      break;
    case "close-tag":
      closeDialog("tagDialog");
      break;
    case "create-tag":
      event.preventDefault();
      if (createTag($("#tagNameInput").value)) {
        closeDialog("tagDialog");
        showToast("新的知识分区已创建");
      }
      break;
    case "focus-search":
      openSearchLayer();
      break;
    case "toggle-sidebar":
      $("#sidebar").classList.toggle("open");
      $("#mobileScrim").classList.toggle("open");
      break;
    case "detail-back":
      setView(state.returnView || "notes");
      break;
    case "toggle-favorite-card":
      event.preventDefault();
      event.stopPropagation();
      toggleFavorite(element.dataset.id);
      break;
    case "toggle-favorite-detail":
      toggleFavorite(state.activeNoteId);
      break;
    case "copy-note": {
      const note = getNote(state.activeNoteId);
      if (note) copyText(noteToMarkdown(note));
      break;
    }
    case "export-note":
      exportNote();
      break;
    case "download-attachment":
      downloadAttachment(element.dataset.id, element.dataset.name);
      break;
    case "delete-note":
      deleteNote(state.activeNoteId);
      break;
    case "restore-note":
      restoreNote(element.dataset.id);
      break;
    case "delete-forever":
      deleteForever(element.dataset.id);
      break;
    case "empty-trash":
      emptyTrash();
      break;
    case "add-note-tag":
      addTagToActiveNote();
      break;
    case "remove-note-tag":
      removeTagFromActiveNote(element.dataset.tag);
      break;
    case "clear-library-search":
      state.libraryQuery = "";
      renderView({ focusLibrary: true });
      break;
    case "open-ai":
      event.preventDefault();
      openAIDrawer();
      break;
    case "close-ai":
      closeAIDrawer();
      break;
    case "notifications":
      showToast("今天有 2 条笔记值得回顾");
      break;
    case "profile":
      showToast("个人空间 · 所有内容仅保存在当前浏览器");
      break;
    default:
      break;
  }
}

function bindEvents() {
  document.addEventListener("click", (event) => {
    const actionElement = event.target.closest("[data-action]");
    if (actionElement) {
      handleAction(actionElement.dataset.action, actionElement, event);
      return;
    }

    const importTab = event.target.closest("[data-import-tab]");
    if (importTab) {
      switchImportTab(importTab.dataset.importTab);
      return;
    }

    const navItem = event.target.closest("[data-view]");
    if (navItem) {
      setView(navItem.dataset.view);
      return;
    }

    const tagItem = event.target.closest("[data-tag]");
    if (tagItem) {
      state.currentTag = tagItem.dataset.tag;
      state.libraryQuery = "";
      state.libraryFilter = "all";
      state.activeNoteId = null;
      state.view = "tag";
      history.replaceState(null, "", `#tag=${encodeURIComponent(state.currentTag)}`);
      closeSidebar();
      renderView();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const filter = event.target.closest("[data-filter]");
    if (filter) {
      state.libraryFilter = filter.dataset.filter;
      renderView({ focusLibrary: document.activeElement?.id === "librarySearchInput" });
      return;
    }

    const mode = event.target.closest("[data-mode]");
    if (mode) {
      state.viewMode = mode.dataset.mode;
      renderView();
      return;
    }

    const template = event.target.closest("[data-template]");
    if (template) {
      state.newTemplate = template.dataset.template;
      $$(".template-grid > button").forEach((button) =>
        button.classList.toggle("selected", button === template),
      );
      return;
    }

    const removeFile = event.target.closest("[data-remove-file]");
    if (removeFile) {
      event.preventDefault();
      state.pendingFiles.splice(Number(removeFile.dataset.removeFile), 1);
      renderSelectedFiles();
      return;
    }

    const sampleLink = event.target.closest("[data-sample-link]");
    if (sampleLink) {
      $("#linkInput").value = sampleLink.dataset.sampleLink;
      $("#linkInput").focus();
      return;
    }

    const format = event.target.closest("[data-format]");
    if (format) {
      applyEditorFormat(format.dataset.format);
      return;
    }

    const aiPrompt = event.target.closest("[data-ai-prompt]");
    if (aiPrompt) {
      sendAIMessage(aiPrompt.dataset.aiPrompt);
      return;
    }

    const commandNote = event.target.closest("[data-command-note]");
    if (commandNote) {
      closeSearchLayer();
      openNote(commandNote.dataset.commandNote);
      return;
    }

    const noteElement = event.target.closest("[data-note-id]");
    if (noteElement && (!event.target.closest("button") || event.target.closest(".related-note"))) {
      openNote(noteElement.dataset.noteId);
      return;
    }

    if (event.target.classList.contains("dialog-backdrop")) {
      if (event.target.id) closeDialog(event.target.id);
      return;
    }

    if (event.target.id === "searchLayer") {
      closeSearchLayer();
      return;
    }

    if (event.target.id === "mobileScrim") {
      closeSidebar();
    }
  });

  document.addEventListener("input", (event) => {
    const target = event.target;
    if (target.id === "librarySearchInput") {
      state.libraryQuery = target.value;
      renderView({ focusLibrary: true });
      return;
    }
    if (target.id === "editorTitle" || target.id === "noteContent") {
      if (target.id === "editorTitle") resizeEditorTitle();
      scheduleEditorSave();
      return;
    }
    if (target.id === "globalSearchInput") {
      state.commandIndex = 0;
      renderCommandResults(target.value);
      return;
    }
    if (target.id === "aiInput") {
      resizeAITextarea();
    }
  });

  document.addEventListener("change", (event) => {
    if (event.target.id === "sortSelect") {
      state.sortMode = event.target.value;
      renderView();
    }
  });

  $("#fileInput").addEventListener("change", (event) => {
    addPendingFiles(event.target.files);
  });

  const dropzone = $("#dropzone");
  ["dragenter", "dragover"].forEach((name) => {
    dropzone.addEventListener(name, (event) => {
      event.preventDefault();
      dropzone.classList.add("dragover");
    });
  });
  ["dragleave", "drop"].forEach((name) => {
    dropzone.addEventListener(name, (event) => {
      event.preventDefault();
      dropzone.classList.remove("dragover");
    });
  });
  dropzone.addEventListener("drop", (event) => {
    if (event.dataTransfer?.files?.length) addPendingFiles(event.dataTransfer.files);
  });

  $("#newNoteTitleInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      createBlankNote();
    }
  });

  $("#tagNameInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (createTag($("#tagNameInput").value)) {
        closeDialog("tagDialog");
        showToast("新的知识分区已创建");
      }
    }
  });

  $("#aiForm").addEventListener("submit", (event) => {
    event.preventDefault();
    sendAIMessage($("#aiInput").value);
  });

  $("#aiInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendAIMessage($("#aiInput").value);
    }
  });

  $("#globalSearchInput").addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveCommandSelection(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveCommandSelection(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      openCommandResult();
    }
  });

  document.addEventListener("keydown", (event) => {
    const isTyping =
      event.target.matches("input, textarea, [contenteditable='true']") ||
      event.target.closest("[contenteditable='true']");

    if (event.target.id === "editorTitle" && event.key === "Enter") {
      event.preventDefault();
      event.target.blur();
      return;
    }

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openSearchLayer();
      return;
    }

    if (event.key === "Escape") {
      if ($("#searchLayer").classList.contains("open")) {
        closeSearchLayer();
      } else if ($$(".dialog-backdrop.open").length) {
        const openDialogElement = $(".dialog-backdrop.open");
        if (openDialogElement.id) closeDialog(openDialogElement.id);
      } else if ($("#aiDrawer").classList.contains("open")) {
        closeAIDrawer();
      } else {
        closeSidebar();
      }
      return;
    }

    if (isTyping) return;
    if (event.key.toLowerCase() === "n") {
      event.preventDefault();
      openNewNoteDialog();
    } else if (event.key === "/") {
      event.preventDefault();
      openSearchLayer();
    }
  });

  window.addEventListener("beforeunload", () => {
    if (state.view === "detail") {
      const note = getNote(state.activeNoteId);
      if (note) {
        note.title = $("#editorTitle")?.value.trim() || note.title;
        note.content = $("#noteContent")?.innerHTML || note.content;
        persist();
      }
    }
  });
}

function init() {
  loadData();
  bindEvents();
  updateSidebarStats();
  renderSidebarTags();

  const hash = decodeURIComponent(window.location.hash.slice(1));
  if (hash === "import") {
    renderView();
    openImport("file");
    return;
  }
  if (hash.startsWith("note=")) {
    const noteId = hash.slice(5);
    if (getNote(noteId) && !getNote(noteId).deleted) {
      state.activeNoteId = noteId;
      state.view = "detail";
      renderView();
      return;
    }
  }
  if (hash.startsWith("tag=")) {
    const tag = hash.slice(4);
    if (tag) {
      state.currentTag = tag;
      state.view = "tag";
      renderView();
      return;
    }
  }
  if (["dashboard", "notes", "favorites", "recent", "sources", "trash"].includes(hash)) {
    state.view = hash;
  }
  renderView();
}

init();
