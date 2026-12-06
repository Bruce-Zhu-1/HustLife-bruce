import { Hono } from 'hono';
import {
  RouteQuerySchema,
  findShortestCampusPath,
  fuzzyScore,
  type CampusMapEdge,
  type CampusMapNode,
} from '@hustlife/shared';
import { getDb } from '../../infra/db/client.js';

export const mapRoutes = new Hono();

function readGraph() {
  const db = getDb();
  const nodes: CampusMapNode[] = db.queryAll<Record<string, unknown>>(`SELECT * FROM map_nodes ORDER BY zone, name`).map((n) => ({
    id: String(n.id),
    name: String(n.name),
    shortName: String(n.short_name),
    aliases: JSON.parse(String(n.aliases_json || '[]')),
    category: n.category as CampusMapNode['category'],
    zone: n.zone as CampusMapNode['zone'],
    x: Number(n.x),
    y: Number(n.y),
    description: String(n.description),
    openHours: String(n.open_hours),
    tags: JSON.parse(String(n.tags_json || '[]')),
  }));
  const edges: CampusMapEdge[] = db.queryAll<Record<string, unknown>>(`SELECT * FROM map_edges`).map((e) => ({
    id: String(e.id),
    fromId: String(e.from_id),
    toId: String(e.to_id),
    distanceMeters: Number(e.distance_meters),
    sheltered: Boolean(e.sheltered),
    steepSlope: Boolean(e.steep_slope),
    roadName: String(e.road_name),
  }));
  return { nodes, edges };
}

mapRoutes.get('/graph', (c) => {
  const { nodes, edges } = readGraph();
  return c.json({ nodes, edges });
});

/**
 * 教学楼/地标拼写容错模糊搜索（借鉴 TUM NavigaTUM，支持拼音首字母如 x12/d9/bjy/jwp）
 */
mapRoutes.get('/search', (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const category = c.req.query('category');
  const { nodes } = readGraph();

  const scored = nodes
    .filter((n) => !category || category === 'all' || n.category === category)
    .map((node) => {
      const score = fuzzyScore(q, [node.name, node.shortName, node.zone, ...node.aliases, ...node.tags]);
      return { node, score };
    })
    .filter((r) => (q ? r.score >= 30 : true))
    .sort((a, b) => b.score - a.score);

  return c.json({ results: scored });
});

/**
 * 校园路网最短路径导航（Dijkstra + 三策略：fastest / sheltered / accessible）
 */
mapRoutes.get('/route', (c) => {
  const parsed = RouteQuerySchema.safeParse({
    from: c.req.query('from'),
    to: c.req.query('to'),
    strategy: c.req.query('strategy') ?? 'fastest',
  });
  if (!parsed.success) return c.json({ error: '请提供有效的起点和终点节点 ID' }, 400);

  const { nodes, edges } = readGraph();
  const result = findShortestCampusPath(nodes, edges, parsed.data.from, parsed.data.to, parsed.data.strategy);
  if (!result) return c.json({ error: '未找到可达路线，请检查建筑节点 ID' }, 404);

  return c.json({ route: result });
});
