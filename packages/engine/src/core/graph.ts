export interface GraphKey {
  readonly type: string;
  readonly id: string;
}

export interface Entity {
  readonly key: GraphKey;
  readonly record: Record<string, unknown>;
}

export interface RelationshipKey {
  readonly key: GraphKey;
  readonly from: GraphKey;
  readonly to: GraphKey;
}

export interface Relationship extends RelationshipKey {
  readonly record: Record<string, unknown>;
}

function identity(key: GraphKey): string {
  if (
    typeof key?.type !== "string" ||
    !key.type.trim() ||
    typeof key.id !== "string" ||
    !key.id.trim()
  ) {
    throw new TypeError("Graph keys require a nonempty string type and ID");
  }
  // Tuple encoding preserves leading zeroes, punctuation and component boundaries.
  return JSON.stringify([key.type, key.id]);
}

function linkIdentity({ key, from, to }: RelationshipKey): string {
  return JSON.stringify([identity(key), identity(from), identity(to)]);
}

interface Vertex {
  entity: Entity;
  incident: Set<string>;
}

/** Synchronous store for normalized records. Internal references never escape. */
export class GraphStore {
  readonly #vertices = new Map<string, Vertex>();
  readonly #links = new Map<string, Relationship>();

  get entityCount() {
    return this.#vertices.size;
  }
  get relationshipCount() {
    return this.#links.size;
  }

  getEntity(key: GraphKey) {
    return structuredClone(this.#vertices.get(identity(key))?.entity);
  }

  getRelationship(key: RelationshipKey) {
    return structuredClone(this.#links.get(linkIdentity(key)));
  }

  incidentRelationships(key: GraphKey): Relationship[] {
    const vertex = this.#vertices.get(identity(key));
    if (!vertex) return [];
    return structuredClone(
      Array.from(vertex.incident, (id) => this.#links.get(id)!),
    );
  }

  /** Return the replaced entity, or undefined for a new identity. */
  upsertEntity(entity: Entity): Entity | undefined {
    const id = identity(entity.key);
    const previous = this.#vertices.get(id);
    this.#vertices.set(id, {
      entity: structuredClone(entity),
      incident: previous?.incident ?? new Set(),
    });
    return previous?.entity;
  }

  /** Both endpoints must already exist. Repeated edges retain one index entry. */
  upsertRelationship(link: Relationship): Relationship | undefined {
    const id = linkIdentity(link);
    const from = this.#vertices.get(identity(link.from));
    const to = this.#vertices.get(identity(link.to));
    if (!from || !to)
      throw new RangeError("Both relationship endpoints must exist");
    const previous = this.#links.get(id);
    this.#links.set(id, structuredClone(link));
    from.incident.add(id);
    to.incident.add(id);
    return previous;
  }

  removeRelationship(key: RelationshipKey): Relationship | undefined {
    return this.#unlink(linkIdentity(key));
  }

  #unlink(id: string) {
    const link = this.#links.get(id);
    if (link) {
      this.#vertices.get(identity(link.from))!.incident.delete(id);
      this.#vertices.get(identity(link.to))!.incident.delete(id);
      this.#links.delete(id);
    }
    return link;
  }

  removeEntity(key: GraphKey) {
    const id = identity(key);
    const vertex = this.#vertices.get(id);
    if (!vertex) return undefined;
    const relationships = [...vertex.incident].map((link) =>
      this.#unlink(link)!,
    );
    this.#vertices.delete(id);
    return { entity: vertex.entity, relationships };
  }

  entityKeys() {
    return Array.from(this.#vertices.values(), ({ entity }) => ({
      type: entity.key.type,
      id: entity.key.id,
    }));
  }

  snapshot() {
    return structuredClone({
      entities: Array.from(this.#vertices.values(), (vertex) => vertex.entity),
      relationships: [...this.#links.values()],
    });
  }
}
