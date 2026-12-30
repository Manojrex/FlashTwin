"""Experimental 2D connectivity on clipped road linework."""

from math import dist
from heapq import heappush, heappop
from shapely import get_parts, union_all
from shapely.geometry import LineString
from .gis import cells


def path(city, peak, start, finish):
    n = int(len(peak) ** 0.5)
    roads = [LineString(o["pts"]) for o in city["objects"] if o["kind"] == "road"]
    graph = {}
    for line in get_parts(union_all(roads)):
        pts = list(line.coords)
        for u, v in zip(pts, pts[1:]):
            graph.setdefault(u, [])
            graph.setdefault(v, [])
            if any(peak[i] >= 0.1 for i in cells(dict(kind="road", pts=[u, v]), n)):
                continue
            graph[u].append(v)
            graph[v].append(u)
    if not graph:
        return None

    def snap(p):
        return min(graph, key=lambda x: dist(x, p))

    origin, end = snap(start), snap(finish)
    if origin == end or max(dist(start, origin), dist(finish, end)) > 100:
        return None
    queue = [(0, origin)]
    weights = {origin: 0}
    previous = {}
    while queue:
        length, node = heappop(queue)
        if node == end:
            pts = [end]
            while pts[-1] != origin:
                pts.append(previous[pts[-1]])
            return dict(points=pts[::-1], length=length)
        if length != weights[node]:
            continue
        for neighbor in graph[node]:
            cost = length + dist(node, neighbor)
            if cost < weights.get(neighbor, float("inf")):
                weights[neighbor] = cost
                previous[neighbor] = node
                heappush(queue, (cost, neighbor))
    return None
