import { EntityId } from "./types";

export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface SpatialItem {
  id: EntityId;
  bounds: AABB;
}

interface OctreeNode {
  bounds: AABB;
  depth: number;
  items: SpatialItem[];
  children?: OctreeNode[];
}

function intersects(a: AABB, b: AABB): boolean {
  return (
    a.minX <= b.maxX && a.maxX >= b.minX &&
    a.minY <= b.maxY && a.maxY >= b.minY &&
    a.minZ <= b.maxZ && a.maxZ >= b.minZ
  );
}

function contains(outer: AABB, inner: AABB): boolean {
  return (
    inner.minX >= outer.minX && inner.maxX <= outer.maxX &&
    inner.minY >= outer.minY && inner.maxY <= outer.maxY &&
    inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
  );
}

function split(bounds: AABB): AABB[] {
  const midX = (bounds.minX + bounds.maxX) * 0.5;
  const midY = (bounds.minY + bounds.maxY) * 0.5;
  const midZ = (bounds.minZ + bounds.maxZ) * 0.5;

  const x = [bounds.minX, midX, bounds.maxX];
  const y = [bounds.minY, midY, bounds.maxY];
  const z = [bounds.minZ, midZ, bounds.maxZ];

  const children: AABB[] = [];
  for (let xi = 0; xi < 2; xi++) {
    for (let yi = 0; yi < 2; yi++) {
      for (let zi = 0; zi < 2; zi++) {
        children.push({
          minX: x[xi],
          maxX: x[xi + 1],
          minY: y[yi],
          maxY: y[yi + 1],
          minZ: z[zi],
          maxZ: z[zi + 1]
        });
      }
    }
  }
  return children;
}

export class OctreeSpatialIndex {
  private root: OctreeNode;

  constructor(
    worldBounds: AABB,
    private readonly maxDepth = 6,
    private readonly maxItemsPerNode = 16
  ) {
    this.root = { bounds: worldBounds, depth: 0, items: [] };
  }

  public clear(): void {
    this.root = {
      bounds: this.root.bounds,
      depth: 0,
      items: []
    };
  }

  public insert(item: SpatialItem): void {
    if (!intersects(this.root.bounds, item.bounds)) {
      return;
    }
    this.insertNode(this.root, item);
  }

  public query(bounds: AABB): SpatialItem[] {
    const results: SpatialItem[] = [];
    this.queryNode(this.root, bounds, results);
    return results;
  }

  private insertNode(node: OctreeNode, item: SpatialItem): void {
    if (node.depth < this.maxDepth) {
      if (!node.children && node.items.length >= this.maxItemsPerNode) {
        node.children = split(node.bounds).map((childBounds) => ({
          bounds: childBounds,
          depth: node.depth + 1,
          items: []
        }));

        const leftovers = node.items;
        node.items = [];
        for (const existing of leftovers) {
          this.insertNode(node, existing);
        }
      }

      if (node.children) {
        for (const child of node.children) {
          if (contains(child.bounds, item.bounds)) {
            this.insertNode(child, item);
            return;
          }
        }
      }
    }

    node.items.push(item);
  }

  private queryNode(node: OctreeNode, bounds: AABB, out: SpatialItem[]): void {
    if (!intersects(node.bounds, bounds)) {
      return;
    }

    for (const item of node.items) {
      if (intersects(item.bounds, bounds)) {
        out.push(item);
      }
    }

    if (!node.children) {
      return;
    }

    for (const child of node.children) {
      this.queryNode(child, bounds, out);
    }
  }
}

export function aabbFromCenterHalfExtents(
  x: number,
  y: number,
  z: number,
  halfX: number,
  halfY: number,
  halfZ: number
): AABB {
  return {
    minX: x - halfX,
    maxX: x + halfX,
    minY: y - halfY,
    maxY: y + halfY,
    minZ: z - halfZ,
    maxZ: z + halfZ
  };
}
