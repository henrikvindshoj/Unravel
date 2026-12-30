import {
  createResultBatch,
  type BatchRequest,
  type BatchOptions,
} from "./connectors/pagination.js";
import type { GraphKey } from "./core/graph.js";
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
  container: HTMLElement;
  theme?: Theme;
  display?: CardOptions;
  navigation?: Navigation;
  history?: HistoryOptions;
}
/** Owns exactly one canvas. Multiple instances may share a document. */
export class Unravel {
  readonly #graph: GraphSession;
  readonly connectors = new ConnectorRegistry();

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
    "dispose" | "on" | "entityLifetime" | "commitLayout" | "placement"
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

  readonly #navigation: Navigation | undefined;
  readonly #display: CardOptions | undefined;
  constructor({
    container,
    theme = "dark",
    display,
    navigation,
    history,
  }: MountOptions) {
    this.#graph = new GraphSession(history, () =>
      this.#renderer?.captureLayout(),
    );
    this.#display = display;
    this.#navigation = navigation;
    this.#container = container;
    this.#theme = theme;
  }

  async initialize(): Promise<void> {
    if (!this.#container)
      throw new Error("Cannot initialize a disposed Unravel instance");
    if (this.#renderer) return;
    // The initial snapshot already includes all pre-mount edits.
    this.#graph.on("graphChanged", ({ restoredLayout }) =>
      this.#renderer?.invalidate(restoredLayout),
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
    );
  }

  get #mounted() {
    if (!this.#renderer)
      throw new Error("Expected an initialized Unravel instance");
    return this.#renderer;
  }

  get selectedCards() {
    return this.#mounted.selectedCards();
  }
  unpinSelected() {
    this.#mounted.unpinSelected();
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
    if (!this.#container)
      throw new Error("Cannot change a disposed Unravel instance");
    this.#theme = theme;
    this.#renderer?.setTheme(theme);
  }

  dispose() {
    if (!this.#container) return;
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
