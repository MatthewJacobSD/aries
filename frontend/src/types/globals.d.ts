/**
 * Shared ambient contracts for the classic global-IIFE frontend.
 *
 * These declarations document the script-order contracts between js/ files.
 * They are type-only: every module remains a standalone classic script when
 * compiled, so the existing static Vercel deployment is unchanged.
 */

type AriesRecord = Record<string, unknown>;
type AriesApiResult = AriesRecord | AriesRecord[] | boolean | null;

interface AriesUser extends AriesRecord {
  id?: string;
  full_name?: string;
  email?: string;
  role?: string;
  onboarding_completed?: boolean;
  onboarding_role?: string;
  onboarding_workspace?: string;
  onboarding_platforms?: unknown;
  onboarding_team?: string;
}

interface AriesRequestOptions extends RequestInit {
  headers?: Record<string, string>;
}

interface AriesError extends Error {
  status?: number;
  code?: string;
}

interface AriesConfig {
  API_URL: string;
  WS_URL: string;
  LOCAL_API_URL: string;
  LOCAL_WS_URL: string;
}

interface AriesServices {
  API_URL: string;
  WS_URL: string;
  ONBOARD_KEY: string;
  DRAFT_KEY: string;
  api(endpoint: string, options?: AriesRequestOptions): Promise<AriesApiResult>;
  checkSession(): Promise<AriesUser | null>;
  getSession(options?: {refresh?: boolean}): Promise<AriesUser | null>;
  currentLocation(): string;
  safeNext(value: unknown): string | null;
  loginHref(next: unknown): string;
  redirectToLogin(next: unknown): void;
  protectPage(): Promise<AriesUser | null>;
  signOut(): Promise<void>;
}

interface AriesUtils {
  scrollLocks: Set<unknown>;
  formatNum(value: unknown): string;
  escapeHtml(value: unknown): string;
  getParam(name: string): string | null;
  setScrollLock(owner: unknown, locked: boolean): void;
  isCompactViewport(): boolean;
  toggleSiteNav(button: HTMLElement): void;
}

interface AriesNavigation {
  renderSiteNav(user: AriesUser | null): void;
  renderAccountSidebar(activeFile?: string): void;
}

interface AriesModalOptions {
  role?: string;
  labelledBy?: string;
  initialFocus?: HTMLElement;
  removeOnClose?: boolean;
  onClosed?: (reason: string) => void;
  onDismiss?: (reason: string) => void;
}

interface AriesConfirmOptions {
  cancelLabel?: string;
  confirmLabel?: string;
  danger?: boolean;
}

interface AriesToastOptions {
  duration?: number;
}

interface AriesModal {
  showToast(
    type: string,
    title: unknown,
    message: unknown,
    options?: AriesToastOptions
  ): {close: () => void};
  openModal(overlay: HTMLElement, options?: AriesModalOptions): {close: () => void};
  closeModal(overlay: HTMLElement, reason?: string): void;
  confirmDialog(
    title: unknown,
    message: unknown,
    options?: AriesConfirmOptions
  ): Promise<boolean>;
}

interface AriesTheme {
  get(): string;
  apply(theme: string): string;
}

interface AriesSession {
  getSession(options?: {refresh?: boolean}): Promise<AriesUser | null>;
  signOut(): Promise<void>;
}

interface AriesLogoOptions {
  className?: string;
  src?: string;
  alt?: string | null;
  monochrome?: boolean;
}

type AriesLogoFactory = (options?: AriesLogoOptions) => string;

interface AriesDetail {
  api(endpoint: string, options?: AriesRequestOptions): Promise<AriesApiResult>;
  getParam(name: string): string | null;
  formatNum(value: unknown): string;
  escapeHtml(value: unknown): string;
  showEmpty(id: string): void;
  showContent(id: string): void;
}

interface AriesListState {
  filters: AriesRecord;
  preset: AriesRecord;
}

interface AriesListControllerOptions {
  name: string;
  endpoint: string;
  listId: string;
  limit?: number;
  onLoad?: (data: AriesRecord, items: AriesRecord[], state: AriesListState) => void;
  render: (items: AriesRecord[]) => void;
}

interface AriesListController {
  refresh(): Promise<void>;
  setPreset(preset: AriesRecord): void;
}

type AriesListControllerFactory = (options: AriesListControllerOptions) => AriesListController;

interface AriesDashboardUI {
  showFilled(pane: string): void;
  showEmpty(pane: string): void;
  setPaneBusy(id: string, busy: boolean): void;
}

interface AriesWebSocket {
  connect(): void;
  stop(): void;
  reconnect(): void;
  on(type: string, handler: (message?: unknown) => void): void;
  off(type: string, handler: (message?: unknown) => void): void;
  getStatus(): string;
}

interface AriesKnowledgeQuestion extends AriesRecord {
  id: string;
  question: string;
  answer: string;
  contexts?: unknown[];
  featured?: boolean;
  keywords?: unknown[];
  priority?: number;
}

interface AriesKnowledgeAnswer {
  answer: string;
  known: boolean;
  id: string;
  category: string | null;
  question?: string;
}

interface AriesContextConfig {
  quickQuestionIds?: string[];
  [key: string]: unknown;
}

interface AriesKnowledge {
  DATA_URL: string;
  load(): Promise<unknown>;
  ready(): Promise<unknown>;
  answerFor(text: unknown, options?: AriesKnowledgeOptions): Promise<AriesKnowledgeAnswer>;
  questions(options?: AriesKnowledgeQueryOptions): AriesKnowledgeQuestion[];
  resolveContext(value: unknown): string;
  contextConfig(name: unknown): AriesContextConfig | null;
  readonly supportEmail: string;
  readonly fallback: string;
  readonly status: {loaded: boolean; attempted: boolean; url: string};
}

interface AriesKnowledgeOptions {
  categories?: string[];
  context?: string;
}

interface AriesKnowledgeQueryOptions extends AriesKnowledgeOptions {
  ids?: string[];
  limit?: number;
}

interface AriesSupportMountOptions {
  compact?: boolean;
  onClose?: () => void;
}

interface AriesSupportController {
  ask(text: unknown): Promise<void>;
  showEscalation(): void;
  focus(): void;
}

interface AriesSupport {
  answerFor(text: unknown): Promise<AriesKnowledgeAnswer>;
  mount(
    container: HTMLElement | null,
    options?: AriesSupportMountOptions
  ): AriesSupportController | null;
  SUPPORT_EMAIL: string;
}

interface AriesWorkspaceAssistantController {
  open(): void;
  close(restoreFocus?: boolean): void;
  ask(text: unknown): Promise<void>;
  setContext(label: unknown): void;
  readonly context: string;
}

interface AriesWorkspaceAssistant {
  mount(): AriesWorkspaceAssistantController | null;
  answerFor(text: unknown, context?: string): Promise<AriesKnowledgeAnswer>;
  setContext(label: unknown): void;
  open(): void;
  close(): void;
  PANE_LABELS: Record<string, string>;
  SUPPORT_EMAIL: string;
}

interface AriesApi {
  API_URL: string;
  WS_URL: string;
  ONBOARD_KEY: string;
  DRAFT_KEY: string;
  api(endpoint: string, options?: AriesRequestOptions): Promise<AriesApiResult>;
  checkSession(): Promise<AriesUser | null>;
  getSession(options?: {refresh?: boolean}): Promise<AriesUser | null>;
  protectPage(): Promise<AriesUser | null>;
  currentLocation(): string;
  safeNext(value: unknown): string | null;
  loginHref(next: unknown): string;
  redirectToLogin(next: unknown): void;
  setScrollLock(owner: unknown, locked: boolean): void;
  isCompactViewport(): boolean;
  signOut(): Promise<void>;
  showToast(
    type: string,
    title: unknown,
    message: unknown,
    options?: AriesToastOptions
  ): {close: () => void};
  openModal(overlay: HTMLElement, options?: AriesModalOptions): {close: () => void};
  closeModal(overlay: HTMLElement, reason?: string): void;
  confirmDialog(
    title: unknown,
    message: unknown,
    options?: AriesConfirmOptions
  ): Promise<boolean>;
  formatNum(value: unknown): string;
  escapeHtml(value: unknown): string;
  getParam(name: string): string | null;
  toggleSiteNav(button: HTMLElement): void;
  renderSiteNav(user: AriesUser | null): void;
  renderAccountSidebar(activeFile?: string): void;
}

interface Window {
  AriesConfig: AriesConfig;
  AriesServices: AriesServices;
  AriesUtils: AriesUtils;
  AriesNavigation: AriesNavigation;
  AriesModal: AriesModal;
  Aries: AriesApi;
  AriesTheme: AriesTheme;
  AriesSession: AriesSession;
  AriesLogo: AriesLogoFactory;
  AriesDetail: AriesDetail;
  AriesListController: AriesListControllerFactory;
  AriesDashboardUI?: AriesDashboardUI;
  AriesWorkspaceAssistant?: AriesWorkspaceAssistant;
  AriesWS?: AriesWebSocket;
  AriesKnowledge?: AriesKnowledge;
  AriesSupport?: AriesSupport;
  loadTasksFilter?: (filter: string) => void;
}
