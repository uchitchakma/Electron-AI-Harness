export type ProviderKind = "local_gguf" | "open_ai_compat";

export interface ModelProfile {
  id: string;
  name: string;
  subtitle: string;
  kind: ProviderKind;
  model_path?: string;
  base_url?: string;
  model_id?: string;
  api_key?: string;
  bundled: boolean;
  context_length: number;
}

export type Role = "system" | "user" | "assistant" | "tool";

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolResult {
  tool_call_id: string;
  name: string;
  output: string;
  is_error: boolean;
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  thought?: string;
  tool_calls?: ToolCall[];
  tool_result?: ToolResult;
  created_at: string;
}

export interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  updated_at: string;
}

export type AgentMode = "agent" | "chat";

export const BUNDLED_MODEL: ModelProfile = {
  id: "electron-ai-300m",
  name: "Electron AI",
  subtitle: "300M · Local · Built-in",
  kind: "local_gguf",
  model_path: "models/electron-ai-300m.gguf",
  model_id: "electron-ai-300m",
  bundled: true,
  context_length: 8192,
};

export const MODEL_PRESETS: Array<Omit<ModelProfile, "id">> = [
  {
    name: "Ollama (Local)",
    subtitle: "OpenAI-compat · localhost:11434",
    kind: "open_ai_compat",
    base_url: "http://localhost:11434/v1",
    model_id: "qwen2.5-coder:7b",
    bundled: false,
    context_length: 32768,
  },
  {
    name: "LM Studio (Local)",
    subtitle: "OpenAI-compat · localhost:1234",
    kind: "open_ai_compat",
    base_url: "http://localhost:1234/v1",
    model_id: "local-model",
    bundled: false,
    context_length: 32768,
  },
  {
    name: "Custom Local GGUF",
    subtitle: "Local weights · llama.cpp",
    kind: "local_gguf",
    model_path: "models/custom.gguf",
    model_id: "custom-gguf",
    bundled: false,
    context_length: 8192,
  },
];
