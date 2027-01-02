import {
  refreshRecords,
  type RefreshTarget,
  type RefreshOptions,
} from "./connectors/refresh.js";
export type {
  RefreshTarget,
  RefreshOptions,
  RefreshResult,
} from "./connectors/refresh.js";
import { serializeWorkspace, type WorkspaceSnapshot } from "./workspace.js";
export {
  serializeWorkspace,
  workspaceByteLimit,
  parseWorkspace,
  type WorkspaceSnapshot,
  type WorkspaceInput,
} from "./workspace.js";
import { Presentation, type UIAdapters } from "./adapters.js";
import { bindPresentation } from "./renderer/presentation.js";
export type { ContextRequest, Inspection, UIAdapters } from "./adapters.js";
import {
  createResultBatch,
  type BatchRequest,
  type BatchOptions,
} from "./connectors/pagination.js";
import { normalizeResults } from "./configuration/mapping.js";
import type { Configuration } from "./configuration/references.js";
import { RequestFailure } from "./connectors/recovery.js";
import { ExpansionSessions } from "./connectors/expansion.js";
import type { Entity, GraphKey } from "./core/graph.js";
export { RequestFailure } from "./connectors/recovery.js";
export {
  createResultBatch,
  type BatchOptions,
  type BatchRequest,
  type ResultPage,
} from "./connectors/pagination.js";
export {
  SessionCredentials,
  type CredentialProvider,
  type CredentialScope,
} from "./connectors/credentials.js";
export {
  buildRestRequest,
  createRestConnector,
  getCredentialScope,
} from "./connectors/rest.js";
import { ConnectorRegistry, type Connector } from "./connectors/registry.js";
export {
  ConnectorRegistry,
  type Connector,
  type ConnectorRequest,
  type ConnectorResponse,
} from "./connectors/registry.js";
export { normalizeResults, MappingError } from "./configuration/mapping.js";
export {
  loadConfiguration,
  ConfigurationLoadError,
  configurationByteLimit,
} from "./connectors/configuration.js";
export type {
  Configuration,
  ResultMapping,
} from "./configuration/references.js";
export { resolvePath } from "./configuration/path.js";
export {
  interpolateRecord,
  resolveFields,
  type PropertyConfig,
  type TextField,
} from "./configuration/text.js";
export {
  validateConfiguration,
  type ConfigurationError,
} from "./configuration/validate.js";
import type { HistoryOptions } from "./core/history.js";
export type { HistoryOptions };
export type { GraphEdit, Placement } from "./core/edits.js";
import type { Navigation } from "./renderer/camera.js";
export {
  minZoom,
  maxZoom,
  type Insets,
  type Navigation,
} from "./renderer/camera.js";
export type {
  RelationshipConfig,
  RelationshipDescription,
} from "./renderer/relationship.js";
import type { CardOptions } from "./renderer/scene.js";
export {
  describeCard,
  type CardDescription,
  type CardConfig,
} from "./renderer/card.js";
import { GraphSession, type GraphEvents } from "./core/session.js";
export type { GraphEvents } from "./core/session.js";
import { CanvasRenderer, type Theme } from "./renderer/canvas.js";
import type { Camera, Point } from "./renderer/viewport.js";
export type { Theme, Camera, Point };
export interface MountOptions {
  container?: HTMLElement;
  adapters?: UIAdapters;
  theme?: Theme;
  display?: CardOptions;
  navigation?: Navigation;
  history?: HistoryOptions;
  workspace?: WorkspaceSnapshot;
}
/** Owns one graph and, when mounted, one canvas. */
export class Unravel {
  readonly #graph: GraphSession;
  readonly ui: Presentation;
  readonly connectors = new ConnectorRegistry();
  readonly #expansions = new ExpansionSessions();
  expansion(config: Configuration, parent: GraphKey, name: string) {
    return this.#expansions.get(this, this.#graph, config, parent, name)
      .session;
  }
  expandMany(
    config: Configuration,
    parents: readonly GraphKey[],
    name: string,
    signal?: AbortSignal,
  ) {
    return this.#expansions.bulk(
      this,
      this.#graph,
      config,
      parents,
      name,
      signal
        ? AbortSignal.any([signal, this.#workspace.signal])
        : this.#workspace.signal,
    );
  }

  refresh(
    config: Configuration,
    target?: RefreshTarget,
    options: RefreshOptions = {},
  ) {
    const signal = options.signal
      ? AbortSignal.any([options.signal, this.#workspace.signal])
      : this.#workspace.signal;
    return refreshRecords(
      this,
      this.#graph,
      config,
      target,
      signal,
      options.onProgress,
    );
  }

  readonly #workspace = new AbortController();

  createResultBatch(
    connector: string,
    request: BatchRequest,
    options: BatchOptions & { parent?: GraphKey } = {},
  ) {
    const { parent, signal, ...settings } = options;
    const lifetimes = [this.#workspace.signal];
    if (signal) lifetimes.push(signal);
    if (parent) lifetimes.push(this.#graph.entityLifetime(parent));
    return createResultBatch(this.connectors, connector, request, {
      ...settings,
      signal: AbortSignal.any(lifetimes),
    });
  }

  /** Resolve one detail projection. Only the caller decides whether to commit it. */
  async loadEntityDetails(
    config: Configuration,
    source: Entity,
    trigger: "inspect" | "add" | "manual",
    options: Pick<BatchOptions, "signal" | "timeoutMs"> & {
      parent?: GraphKey;
    } = {},
  ): Promise<Entity | undefined> {
    const { key, record } = source;
    const details = config.entities[key.type]?.details;
    if (
      !details ||
      (trigger !== "manual" && (details.policy ?? "inspect") !== trigger)
    )
      return;
    const existing = this.#graph.getEntity(key);
    if (trigger === "add" && existing) return;
    const { map, ...request } = details.request;
    const connector = config.apis[request.api]!.connector ?? "rest";
    const batch = this.createResultBatch(
      connector,
      { ...request, variables: record },
      existing ? { ...options, parent: key } : options,
    );
    const page = await batch.loadMore();
    if (page.rows.length !== 1 || page.hasMore)
      throw new RequestFailure("malformed");
    try {
      const result = normalizeResults(config, map, page.rows, key);
      const detail = result.entities.find(
        (e) => e.key.type === key.type && e.key.id === key.id,
      );
      if (!detail) throw new RequestFailure("malformed");
      return { key: detail.key, record: { ...record, ...detail.record } };
    } catch {
      throw new RequestFailure("malformed");
    }
  }

  registerConnector(
    name: string,
    connector: Connector,
    options?: { replace?: boolean },
  ) {
    this.connectors.register(name, connector, options);
  }

  undo() {
    return this.#graph.undo();
  }
  redo() {
    return this.#graph.redo();
  }
  get graph(): Omit<
    GraphSession,
    | "revision"
    | "commitRefresh"
    | "historyToken"
    | "dispose"
    | "on"
    | "entityLifetime"
    | "commitLayout"
    | "placement"
  > {
    return this.#graph;
  }

  on<K extends keyof GraphEvents>(
    name: K,
    callback: (event: GraphEvents[K]) => void,
  ) {
    return this.#graph.on(name, callback);
  }

  #container: HTMLElement | null;
  #theme: Theme;
  #renderer: CanvasRenderer | null = null;

  readonly #initial?: WorkspaceSnapshot["viewport"];
  readonly #navigation: Navigation | undefined;
  readonly #display: CardOptions | undefined;
  constructor({
    container,
    adapters,
    theme = "dark",
    display,
    navigation,
    history,
    workspace,
  }: MountOptions = {}) {
    this.ui = new Presentation(this, this.#workspace.signal, adapters);
    this.#graph = new GraphSession(
      history,
      () => this.#renderer?.captureLayout(),
      (token, direction) => this.#expansions.replay(token, direction),
      workspace,
    );
    if (workspace) this.#initial = { ...workspace.viewport };
    this.#display = display;
    this.#navigation = navigation;
    this.#container = container ?? null;
    this.#theme = theme;
  }

  async initialize(): Promise<void> {
    if (this.#workspace.signal.aborted)
      throw new Error("Cannot initialize a disposed Unravel instance");
    if (!this.#container || this.#renderer) return;
    // The initial snapshot already includes all pre-mount edits.
    this.#graph.on("graphChanged", (event) =>
      this.#renderer?.invalidate(event),
    );
    if (this.#display)
      this.#graph.on("relationshipDiscovered", ({ relationship }) =>
        this.#renderer?.discover(relationship),
      );
    this.#graph.on("layoutChanged", ({ cards, undo }) =>
      this.#renderer?.applyLayout(cards, undo),
    );
    this.#graph.on("entitySelected", ({ keys }) =>
      this.#renderer?.setSelection(keys),
    );
    this.#renderer = new CanvasRenderer(
      this.#container,
      this.#theme,
      () => this.#graph.entityKeys(),
      this.#display && {
        ...this.#display,
        placement: (key) => this.#graph.placement(key),
        commitLayout: (command) => this.#graph.commitLayout(command),
        selection: () => this.#graph.selection(),
        select: (keys) => this.#graph.select(keys),
        read: () => this.#graph.snapshot(),
      },
      this.#navigation,
      this.#initial,
    );
    bindPresentation(
      this,
      this.#container,
      this.#renderer.canvas,
      this.#display,
      this.#workspace.signal,
    );
  }

  get #mounted() {
    if (!this.#renderer)
      throw new Error("Expected an initialized Unravel instance");
    return this.#renderer;
  }

  async serializeWorkspace(configuration: Configuration, name: string) {
    // Deliver queued graph/layout events before reading the matching scene.
    await Promise.resolve();
    const renderer = this.#mounted;
    const placements = renderer.workspaceLayout();
    return serializeWorkspace({
      name,
      configuration,
      ...this.#graph.snapshot(),
      placements,
      viewport: { ...renderer.camera, paused: renderer.physicsPaused },
    });
  }

  async exportPng(density: 1 | 2 = 2) {
    // Deliver queued graph edits without fitting or repainting the live camera.
    await Promise.resolve();
    return this.#mounted.exportPng(density);
  }

  /** Detached positions for secondary views without changing selection or camera. */
  get cardPositions() {
    return structuredClone(this.#mounted.workspaceLayout());
  }

  get selectedCards() {
    return this.#mounted.selectedCards();
  }
  pinSelected() {
    this.#mounted.setSelectedPinned(true);
  }
  unpinSelected() {
    this.#mounted.setSelectedPinned(false);
  }
  setReducedMotion(reduce: boolean) {
    this.#mounted.setReducedMotion(reduce);
  }
  get physicsPaused() {
    return this.#mounted.physicsPaused;
  }
  pausePhysics() {
    this.#mounted.setPhysicsPaused(true);
  }
  resumePhysics() {
    this.#mounted.setPhysicsPaused(false);
  }
  replayLayout() {
    this.#mounted.replayLayout();
  }

  relationshipAt(point: Point) {
    return this.#mounted.relationshipAt(point);
  }
  cardAt(point: Point) {
    return this.#mounted.cardAt(point);
  }
  get camera() {
    return this.#mounted.camera;
  }
  zoomBy(factor: number, focus?: Point) {
    this.#mounted.zoomBy(factor, focus);
  }
  fitToScreen(animate = true) {
    this.#mounted.fitToScreen(animate);
  }
  setCamera(camera: Camera) {
    this.#mounted.setCamera(camera);
  }
  worldToScreen(point: Point) {
    return this.#mounted.viewport.worldToScreen(point);
  }
  screenToWorld(point: Point) {
    return this.#mounted.viewport.screenToWorld(point);
  }

  setTheme(theme: Theme) {
    if (this.#workspace.signal.aborted)
      throw new Error("Cannot change a disposed Unravel instance");
    this.#theme = theme;
    this.#renderer?.setTheme(theme);
  }

  dispose() {
    if (this.#workspace.signal.aborted) return;
    this.#container = null;
    this.#workspace.abort();
    this.#graph.dispose();
    this.#renderer?.dispose();
    this.#renderer = null;
    this.connectors.dispose();
  }
}

export {
  GraphStore,
  type Entity,
  type GraphKey,
  type Relationship,
  type RelationshipKey,
} from "./core/graph.js";
export {
  searchSources,
  addSearchResults,
  type SearchResult,
} from "./connectors/search.js";
export { connectedGroups, connectedPreview } from "./connectors/connected.js";
