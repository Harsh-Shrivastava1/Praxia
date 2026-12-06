export type ChapterIconName =
  | "sparkles"
  | "folder"
  | "files"
  | "compass"
  | "settings"
  | "doc"
  | "sheet"
  | "bot"
  | "workflow"
  | "report"
  | "chat"
  | "check"
  | "activity"
  | "bell"
  | "users";

export interface PracticalTaskGuide {
  id: string;
  label: string;
  icon: ChapterIconName;
  whatYouWantToDo: string;
  whereToGo: string;
  uiLookHint?: {
    sidebarItem?: string;
    buttonLabel: string;
    extraLabel?: string;
  };
  steps: string[];
  whatHappensNext: string;
  whatsNext: string;
  exampleText?: string;
  examplePrompts?: string[];
  actionLink?: {
    label: string;
    to: string;
  };
}

export interface SimpleModuleCard {
  name: string;
  icon: ChapterIconName;
  plainMeaning: string;
  whenToUse: string;
  to?: string;
}

export interface TryItStep {
  stepNumber: number;
  title: string;
  instruction: string;
  actionLabel?: string;
  to?: string;
}

export interface GuideChapter {
  id: "welcome" | "first-project" | "files" | "explore" | "manage";
  number: number;
  shortLabel: string;
  title: string;
  intro: string;
  icon: ChapterIconName;
  modulesOverview?: SimpleModuleCard[];
  tasks?: PracticalTaskGuide[];
  manageItems?: Array<{
    name: string;
    icon: ChapterIconName;
    shortExplanation: string;
    to: string;
  }>;
  tip?: string;
}

export const BEGINNER_CHAPTERS: GuideChapter[] = [
  {
    id: "welcome",
    number: 1,
    shortLabel: "Welcome",
    title: "Welcome to Praxia",
    intro:
      "Praxia is your personal work workspace. You can keep your files, understand information, work with data, do research, use AI tools, and create reports in one place.",
    icon: "sparkles",
    modulesOverview: [
      {
        name: "Projects",
        icon: "folder",
        plainMeaning: "A Project is like a folder for everything related to one task.",
        whenToUse: "Start here whenever you begin a new assignment or goal.",
        to: "/projects",
      },
      {
        name: "Documents",
        icon: "doc",
        plainMeaning: "Documents are files you want to understand or work with.",
        whenToUse: "Upload PDFs, Word files, text notes, or images to read and summarize.",
        to: "/docs",
      },
      {
        name: "Data",
        icon: "sheet",
        plainMeaning: "Data means spreadsheets you want to explore.",
        whenToUse: "Upload CSV or Excel files to check totals, spot charts, and ask questions.",
        to: "/data",
      },
      {
        name: "Research",
        icon: "compass",
        plainMeaning: "Research helps you collect information and organize findings.",
        whenToUse: "Break down a big question, save links, and write down answers.",
        to: "/research",
      },
      {
        name: "AI Assistant",
        icon: "chat",
        plainMeaning: "AI Assistant helps you with questions and tasks.",
        whenToUse: "Ask in plain English when you want summaries, ideas, or help.",
        to: "/assistant",
      },
      {
        name: "Reports & Dashboards",
        icon: "report",
        plainMeaning: "Reports help you present your final work.",
        whenToUse: "Turn your files and numbers into neat, shareable PDF, Word, or Excel files.",
        to: "/insights",
      },
    ],
    tip: "You do not have to use every tool right away. Start with a Project and add one file — everything else stays optional until you need it.",
  },
  {
    id: "first-project",
    number: 2,
    shortLabel: "First Project",
    title: "Start Your First Project",
    intro:
      "Think of a Project as a clean folder on your desk. Creating a project first keeps all your files, questions, charts, and reports together so nothing gets lost.",
    icon: "folder",
    tasks: [
      {
        id: "create-project",
        label: "Create a new project",
        icon: "folder",
        whatYouWantToDo:
          "Make one organized home for all files and work related to a single topic or goal.",
        whereToGo: "Click Projects in the left sidebar, then click the blue New project button at the top right.",
        uiLookHint: {
          sidebarItem: "Projects",
          buttonLabel: "New project",
          extraLabel: "Create & open project",
        },
        steps: [
          "Open Projects from the left sidebar.",
          "Click the New project button at the top right.",
          "Enter a simple Project name.",
          "Add a short note in Goal or summary if you want (this is optional).",
          "Leave visibility and team settings as they are, or open Team access, visibility & appearance if you want a custom color or restricted access.",
          "Click Create & open project.",
          "Praxia opens your new project workspace right away.",
        ],
        whatHappensNext:
          "You see your new project dashboard with tabs for Overview, Documents, Data, Research, Agents, Workflows, and Reports — all empty and ready for your files.",
        whatsNext:
          "Add your first document or spreadsheet inside this project so Praxia has something to work with.",
        exampleText:
          'Imagine you want to prepare a college research report. Create a project called "College Research". Keep all your reading PDFs, notes, spreadsheets, and final report inside it.',
        actionLink: {
          label: "Go to Projects",
          to: "/projects",
        },
      },
    ],
    tip: "Every time you upload a document or dataset later, picking your project name keeps it linked cleanly.",
  },
  {
    id: "files",
    number: 3,
    shortLabel: "Your Files",
    title: "Add Your Files and Start Working",
    intro:
      "Once your project is ready, bring in your reading files or spreadsheets. Praxia reads them for you so you can search, summarize, chart, and ask questions.",
    icon: "files",
    tasks: [
      {
        id: "upload-document",
        label: "Upload a document (PDF, Word, Text)",
        icon: "doc",
        whatYouWantToDo:
          "Put a readable file into Praxia so you can read it, get a summary, pull out key facts, or ask questions about it.",
        whereToGo: "Click Documents in the left sidebar, then click the Upload document button.",
        uiLookHint: {
          sidebarItem: "Documents",
          buttonLabel: "Upload document",
          extraLabel: "Choose Files",
        },
        steps: [
          "Open Documents from the left sidebar.",
          "Click the Upload document button.",
          "Select the relevant project from the Project box if asked.",
          "Click Choose Files (or drag a file into the dashed box). Supported files: PDF (.pdf), Word (.docx), Text (.txt), CSV (.csv), Excel (.xlsx), or Images (.png, .jpg, .jpeg, .webp) up to 25 MB.",
          "Wait a few seconds for the upload and text reading to finish.",
          "When the status turns Ready, click the file name to open it.",
        ],
        whatHappensNext:
          "Your document opens with five simple tabs: Summary (key takeaways), Preview (page viewer), Ask Questions (chat about this file), Extracted Info (detected topics and items), and Activity. You can also click Summarize, Compare, Download, or Generate report near the top.",
        whatsNext:
          "Click Summarize on the Summary tab to get a quick overview, or open Ask Questions to ask anything about the file.",
        exampleText:
          "Note: Text viewing and searching work right away. Automatic AI summaries and Ask Questions require your workspace AI key to be enabled in Settings.",
        actionLink: {
          label: "Go to Documents",
          to: "/docs",
        },
      },
      {
        id: "upload-spreadsheet",
        label: "Upload a spreadsheet (CSV or Excel)",
        icon: "sheet",
        whatYouWantToDo:
          "Turn a table of numbers into clean summaries, automatic charts, quality checks, and plain-English answers.",
        whereToGo: "Click Data in the left sidebar, then click the Add dataset button.",
        uiLookHint: {
          sidebarItem: "Data",
          buttonLabel: "Add dataset",
          extraLabel: "Open Workspace",
        },
        steps: [
          "Open Data from the left sidebar.",
          "Click the Add dataset button.",
          "Select your Project from the Project dropdown if requested.",
          "Choose a CSV, Excel (.xlsx, .xlsm, .xls), TSV, JSON, Parquet, XML, SQLite database, or table file from your computer.",
          "Wait for Praxia to finish reading the columns and checking for blanks or duplicates.",
          "When the dataset shows Ready, click Open Workspace on the right side of its row.",
          "Explore the tabs inside: Overview, Data Preview, Analysis, AI Assistant, Visualizations, Data Quality, Reports, and History & Exports.",
        ],
        whatHappensNext:
          "Praxia counts your rows and columns automatically, gives your file a Data Quality score out of 100, and lets you calculate totals, spot trends, make bar/line/pie charts, or ask questions in everyday English — without writing formulas.",
        whatsNext:
          "Try clicking AI Assistant inside the dataset and asking a question about your numbers, or open Visualizations to build a chart.",
        exampleText:
          'If you have a spreadsheet containing monthly expenses, Praxia can help you understand where your money is going, spot missing entries under Data Quality, and show category charts under Visualizations. (Tip: If you uploaded a CSV or Excel file inside Documents earlier, Data will show an "Analyze in Data Intelligence" button so you can import it in one click.)',
        actionLink: {
          label: "Go to Data",
          to: "/data",
        },
      },
    ],
    tip: "Click each button above to switch between uploading regular reading Documents and exploring Spreadsheet Data.",
  },
  {
    id: "explore",
    number: 4,
    shortLabel: "Other Tools",
    title: "Explore What Praxia Can Do",
    intro:
      "Pick any tool below whenever your project needs it. You never have to use them all at once — choose what matches the work in front of you.",
    icon: "compass",
    tasks: [
      {
        id: "research",
        label: "Research",
        icon: "compass",
        whatYouWantToDo:
          "Break a topic into smaller questions, save your sources, and write down clear findings in one organized notebook.",
        whereToGo: "Click Research in the left sidebar, then click Start research.",
        uiLookHint: {
          sidebarItem: "Research",
          buttonLabel: "Start research",
        },
        steps: [
          "Open Research from the left sidebar.",
          "Click the Start research button.",
          "Type a Research topic and your Main research question (you can also link it to a Project).",
          "Click Start research to open your research workspace.",
          "Use the tabs at the top: 1. Research Plan (add smaller questions), 2. Sources (save links, articles, or files), 3. Findings (write down what you discovered), Notes & Q&A, and 4. Report.",
        ],
        whatHappensNext:
          "Everything you collect for that topic stays grouped neatly under one research card inside your project.",
        whatsNext:
          "When you finish adding findings, open tab 4. Report to turn your research into a formatted briefing.",
        exampleText:
          'Example: Researching a company before applying for a job. Create a topic called "Company Background", add their website and news links under Sources, and list key products and culture notes under Findings.',
        actionLink: {
          label: "Go to Research",
          to: "/research",
        },
      },
      {
        id: "assistant",
        label: "AI Assistant",
        icon: "chat",
        whatYouWantToDo:
          "Ask questions in everyday English about your project, documents, spreadsheets, or research.",
        whereToGo:
          "Click the Ask AI button at the top right from any page, or click AI Assistant at the top of the left sidebar.",
        uiLookHint: {
          sidebarItem: "AI Assistant",
          buttonLabel: "Ask AI",
        },
        steps: [
          "Click Ask AI in the top bar (for a quick side panel) or AI Assistant in the sidebar (for a full chat page).",
          "Pick the project or attach a file/dataset if you want the answer focused on specific work.",
          "Type a plain question in the message box and press Send.",
          "Read the reply and click any small source labels underneath to jump straight to the file or page it used.",
        ],
        whatHappensNext:
          "Your conversation saves automatically on the AI Assistant page so you can come back later, copy answers, or ask follow-up questions.",
        whatsNext:
          "Try one of the example prompts below once your first file is uploaded.",
        examplePrompts: [
          "Summarize this document.",
          "Explain this spreadsheet.",
          "Help me organize my research.",
          "What are the important points in my project?",
        ],
        actionLink: {
          label: "Open AI Assistant",
          to: "/assistant",
        },
      },
      {
        id: "agents",
        label: "AI Agents",
        icon: "bot",
        whatYouWantToDo:
          "Create a reusable AI helper configured for one specific job you do repeatedly.",
        whereToGo: "Click AI Agents in the left sidebar, then click Create AI agent.",
        uiLookHint: {
          sidebarItem: "AI Agents",
          buttonLabel: "Create AI agent",
          extraLabel: "Run task",
        },
        steps: [
          "Open AI Agents from the left sidebar.",
          "Click Create AI agent to start the 5-step setup (Basics, Instructions, Knowledge, Tools & Access, Review & Test).",
          "Give your agent a clear name, write short instructions for what it should do, and attach helpful project files.",
          "Keep approval turned on if you want to check the result before it finishes, then save your agent.",
          "To use it, open the agent, stay on the Test & Run tab, type a task (or click Use example prompt), and click Run task.",
        ],
        whatHappensNext:
          "The agent runs your task using its instructions and attached files, and saves the result in Run History. If approval is required, you can review and approve right inside the run.",
        whatsNext:
          "Try a simple reviewer agent first before connecting it to an automated workflow.",
        exampleText:
          'Example: Create an agent named "Document Reviewer" instructed to list 3 key takeaways and 3 open questions whenever you give it a new file.',
        actionLink: {
          label: "Go to AI Agents",
          to: "/agents",
        },
      },
      {
        id: "workflows",
        label: "Workflows",
        icon: "workflow",
        whatYouWantToDo:
          "Connect multiple Praxia actions together so repetitive work runs automatically instead of click by click.",
        whereToGo: "Click Workflows in the left sidebar, then click Create workflow.",
        uiLookHint: {
          sidebarItem: "Workflows",
          buttonLabel: "Create workflow",
        },
        steps: [
          "Open Workflows from the left sidebar.",
          "Click Create workflow (or open the Templates tab to start from a ready-made example).",
          "Step 1 — Pick When to run: for example, When a document is uploaded, When a dataset is added, Run on demand, or On a schedule.",
          "Step 2 — Pick What to do: choose real Praxia actions like Process & summarize document, Analyze spreadsheet data, Ask an AI agent to review, Create a finished report, or Notify team / send alert.",
          "Name and save your workflow, then run it manually or check the Run History tab to watch each step.",
        ],
        whatHappensNext:
          "When triggered, Praxia runs your chosen steps in order and logs whether each step succeeded, paused for approval, or needs attention.",
        whatsNext:
          "Check My Work or Run History if a step pauses for your review.",
        exampleText:
          'Example: When a document is uploaded -> Process & summarize document -> Create a finished report -> Notify team / send alert.',
        actionLink: {
          label: "Go to Workflows",
          to: "/flow",
        },
      },
      {
        id: "reports",
        label: "Reports & Dashboards",
        icon: "report",
        whatYouWantToDo:
          "View clear charts of your progress and export finished reports ready to share with a manager, client, or teacher.",
        whereToGo:
          "Click Reports & Dashboards in the left sidebar, then click Generate report or New dashboard.",
        uiLookHint: {
          sidebarItem: "Reports & Dashboards",
          buttonLabel: "Generate report",
          extraLabel: "New dashboard",
        },
        steps: [
          "Open Reports & Dashboards from the left sidebar.",
          "On the Reports tab, click Generate report.",
          "Enter a title, pick which Project or files to include, select the sections you want (such as Executive summary, Key metrics, Charts & visuals), and generate.",
          "Preview your finished report on screen, then click PDF, DOCX, Excel, CSV, or ZIP to download a copy.",
          "Switch to the Dashboards tab anytime and click New dashboard (then Add Widget) to pin charts and counts on one screen.",
        ],
        whatHappensNext:
          "Your report stays saved in the Reports library so you can reopen or re-download it whenever you want.",
        whatsNext:
          "Download the PDF version for reading or the Excel version if you want spreadsheet tabs and formulas.",
        exampleText:
          'Example: After adding an expense sheet to your project, generate an Analytical report to download a clean multi-page PDF with charts already inside.',
        actionLink: {
          label: "Go to Reports & Dashboards",
          to: "/insights",
        },
      },
    ],
    tip: "Click any of the five tools above to read how it works without leaving this window.",
  },
  {
    id: "manage",
    number: 5,
    shortLabel: "Manage Work",
    title: "Manage Your Work",
    intro:
      "Once you start using Praxia, these six everyday pages help you stay on top of tasks, recent changes, teammates, and preferences.",
    icon: "settings",
    manageItems: [
      {
        name: "My Work",
        icon: "check",
        shortExplanation:
          "Your daily checklist. Shows anything waiting for your approval, failed tasks, ongoing research, and recently opened files.",
        to: "/my-work",
      },
      {
        name: "Projects",
        icon: "folder",
        shortExplanation:
          "Your full list of project folders. Search, sort, reopen an existing project, or update its settings anytime.",
        to: "/projects",
      },
      {
        name: "Activity",
        icon: "activity",
        shortExplanation:
          "A simple timeline showing recent actions across your workspace — such as uploaded files, finished reports, or agent runs.",
        to: "/activity",
      },
      {
        name: "Notifications",
        icon: "bell",
        shortExplanation:
          "Important updates and alerts. You can also check new alerts from the bell icon in the top-right corner.",
        to: "/notifications",
      },
      {
        name: "Team",
        icon: "users",
        shortExplanation:
          "See everyone in your workspace and their roles. Workspace Owners and Admins can also invite new members here.",
        to: "/team",
      },
      {
        name: "Settings",
        icon: "settings",
        shortExplanation:
          "Update your name, password, workspace preferences, appearance, notifications, AI Preferences (like model settings), and usage.",
        to: "/settings",
      },
    ],
    tip: 'Ready to practice? Switch to the "Try It Yourself" tab at the top (or follow the quick checklist below) to create your very first project.',
  },
];

export const TRY_IT_YOURSELF_STEPS: TryItStep[] = [
  {
    stepNumber: 1,
    title: 'Create a project called "My First Project"',
    instruction:
      'Click Projects in the left sidebar, click New project, type "My First Project", and click Create & open project.',
    actionLabel: "Open Projects",
    to: "/projects",
  },
  {
    stepNumber: 2,
    title: "Upload one document",
    instruction:
      "Open Documents from the sidebar (or stay inside your project's Documents tab), click Upload document, choose a PDF or Word file, and wait until it says Ready.",
    actionLabel: "Open Documents",
    to: "/docs",
  },
  {
    stepNumber: 3,
    title: "Open the document",
    instruction:
      "Click on the file name in the list to open its workspace, read the Summary tab, or check Preview.",
  },
  {
    stepNumber: 4,
    title: "Try asking a question about it",
    instruction:
      'Open the Ask Questions tab inside the document (or click Ask AI in the top-right bar) and ask something simple like "What are the main points here?"',
    actionLabel: "Open AI Assistant",
    to: "/assistant",
  },
  {
    stepNumber: 5,
    title: "Explore the available results",
    instruction:
      "Review the answer, check the Extracted Info tab, or click Generate report at the top right to save a neat summary.",
  },
  {
    stepNumber: 6,
    title: "Visit Data or Research when you have those files",
    instruction:
      "Have a CSV or Excel sheet? Open Data and add it. Want to collect links and notes on a topic? Open Research.",
    actionLabel: "Open Data",
    to: "/data",
  },
  {
    stepNumber: 7,
    title: "See everything stay organized inside your project",
    instruction:
      'Reopen Projects → "My First Project" anytime to see all your files, datasets, research, and reports grouped together.',
  },
];
