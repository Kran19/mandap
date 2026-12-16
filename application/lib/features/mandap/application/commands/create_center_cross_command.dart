import 'dart:math' as math;
import '../../domain/entities/edge_id.dart';
import '../../domain/entities/mandap_edge.dart';
import '../../domain/entities/mandap_layout.dart';
import '../../domain/entities/mandap_node.dart';
import '../../domain/entities/node_id.dart';
import 'mandap_command.dart';

/// Command to atomically create the real structural + cross on MandapLayout.
/// Splits boundary edges at midpoints if needed, creates the center apex node,
/// and connects 4 cross edges. Fully undoable.
class CreateCenterCrossCommand implements MandapCommand {
  final double plotWidth;
  final double plotDepth;
  final double elevation;
  final double preferredPoleSpacing;
  MandapLayout? _previousLayout;

  CreateCenterCrossCommand({
    required this.plotWidth,
    required this.plotDepth,
    this.elevation = 30.0,
    this.preferredPoleSpacing = 30.0,
  });

  @override
  String get description => 'Create Center Cross Structure';

  @override
  MandapLayout execute(MandapLayout currentLayout) {
    _previousLayout = currentLayout;

    final nodes = Map<NodeId, MandapNode>.from(currentLayout.nodes);
    final edges = Map<EdgeId, MandapEdge>.from(currentLayout.edges);

    final targetX = plotWidth / 2.0;
    final targetZ = plotDepth / 2.0;

    bool isPoleNode(MandapNode n) =>
        n.support == NodeSupport.pole ||
        n.type == NodeType.corner ||
        n.type == NodeType.pole;

    // Determine actual layout bounds (minX, maxX, minZ, maxZ)
    double minX = 0.0, maxX = plotWidth, minZ = 0.0, maxZ = plotDepth;
    if (nodes.isNotEmpty) {
      final elevated = nodes.values.where((n) => isPoleNode(n) && !n.isControlPoint);
      final pool = elevated.isNotEmpty ? elevated : nodes.values;
      minX = pool.map((n) => n.x).reduce(math.min);
      maxX = pool.map((n) => n.x).reduce(math.max);
      minZ = pool.map((n) => n.z).reduce(math.min);
      maxZ = pool.map((n) => n.z).reduce(math.max);
    }

    // Find all poles on North boundary (z ~ minZ)
    final northPoles = nodes.values.where((n) =>
        !n.isControlPoint &&
        (n.z - minZ).abs() <= 1.5 &&
        isPoleNode(n)).toList();

    // Find all poles on South boundary (z ~ maxZ)
    final southPoles = nodes.values.where((n) =>
        !n.isControlPoint &&
        (n.z - maxZ).abs() <= 1.5 &&
        isPoleNode(n)).toList();

    // Find all poles on West boundary (x ~ minX)
    final westPoles = nodes.values.where((n) =>
        !n.isControlPoint &&
        (n.x - minX).abs() <= 1.5 &&
        isPoleNode(n)).toList();

    // Find all poles on East boundary (x ~ maxX)
    final eastPoles = nodes.values.where((n) =>
        !n.isControlPoint &&
        (n.x - maxX).abs() <= 1.5 &&
        isPoleNode(n)).toList();

    // If any of the 4 sides has no support pole at all, cannot create cross
    if (northPoles.isEmpty || southPoles.isEmpty || westPoles.isEmpty || eastPoles.isEmpty) {
      return currentLayout;
    }

    // Pick closest pole to target on each boundary wall
    MandapNode findBestPole(List<MandapNode> candidates, double targetCoord, bool isXAxis) {
      final pool = List<MandapNode>.from(candidates);
      pool.sort((a, b) {
        final distA = isXAxis ? (a.x - targetCoord).abs() : (a.z - targetCoord).abs();
        final distB = isXAxis ? (b.x - targetCoord).abs() : (b.z - targetCoord).abs();
        return distA.compareTo(distB);
      });
      return pool.first;
    }

    // Only consider poles strictly inside each wall span; corners on minX/maxX/minZ/maxZ
    // belong to the perpendicular outer wall and must never become cross axes (which would
    // overlap outer perimeter walls and double-count trusses).
    final interiorNorthPoles = northPoles
        .where((n) => n.x > minX + 0.5 && n.x < maxX - 0.5)
        .toList();
    final interiorSouthPoles = southPoles
        .where((n) => n.x > minX + 0.5 && n.x < maxX - 0.5)
        .toList();
    final interiorWestPoles = westPoles
        .where((n) => n.z > minZ + 0.5 && n.z < maxZ - 0.5)
        .toList();
    final interiorEastPoles = eastPoles
        .where((n) => n.z > minZ + 0.5 && n.z < maxZ - 0.5)
        .toList();

    final hasNorthSouthAxis =
        interiorNorthPoles.isNotEmpty && interiorSouthPoles.isNotEmpty;
    final hasWestEastAxis =
        interiorWestPoles.isNotEmpty && interiorEastPoles.isNotEmpty;

    // Single-bay layouts with only corner poles cannot host an interior cross
    // without creating new wall poles or overlapping perimeter walls.
    if (!hasNorthSouthAxis && !hasWestEastAxis) {
      return currentLayout;
    }

    final perimCandidates = nodes.values.where(
      (n) => (n.type == NodeType.corner || n.type == NodeType.perimeterPole) && n.elevation > 0,
    );
    final effectiveElevation = perimCandidates.isNotEmpty
        ? perimCandidates.first.elevation
        : (elevation > 0 ? elevation : 20.0);

    bool isCoincidentNode(MandapNode a, MandapNode b) =>
        (a.x - b.x).abs() < 0.05 &&
        (a.z - b.z).abs() < 0.05 &&
        (a.elevation - b.elevation).abs() < 0.05;

    bool hasCoincidentEdge(NodeId uId, NodeId vId) {
      final u = nodes[uId];
      final v = nodes[vId];
      if (u == null || v == null || isCoincidentNode(u, v)) return true;
      for (final existing in edges.values) {
        if ((existing.startNodeId == uId && existing.endNodeId == vId) ||
            (existing.startNodeId == vId && existing.endNodeId == uId)) {
          return true;
        }
        final es = nodes[existing.startNodeId];
        final ee = nodes[existing.endNodeId];
        if (es == null || ee == null) continue;
        if ((isCoincidentNode(es, u) && isCoincidentNode(ee, v)) ||
            (isCoincidentNode(es, v) && isCoincidentNode(ee, u))) {
          return true;
        }
      }
      return false;
    }

    void connectChainNodes(List<NodeId> chain, String tag) {
      for (int i = 0; i < chain.length - 1; i++) {
        final sId = chain[i];
        final eId = chain[i + 1];
        if (hasCoincidentEdge(sId, eId)) continue;
        final eIdVal = EdgeId('e_${tag}_$i');
        edges[eIdVal] = MandapEdge(
          id: eIdVal,
          startNodeId: sId,
          endNodeId: eId,
          profile: EdgeProfile.box,
          role: TrussMemberRole.upper,
        );
      }
    }

    List<NodeId> buildSpanChain({
      required MandapNode startNode,
      required MandapNode endNode,
      required String tag,
      NodeId? excludeNodeId,
    }) {
      final chain = <NodeId>[startNode.id];
      final poleLocs = _computeArmPoleLocations(
        bNode: startNode,
        cNode: endNode,
        allNodes: nodes,
        preferredSpacing: preferredPoleSpacing,
      );

      for (final loc in poleLocs) {
        final subX = loc.x;
        final subZ = loc.z;

        NodeId? existingSubId;
        for (final n in nodes.values) {
          final dx = n.x - subX;
          final dz = n.z - subZ;
          if ((dx * dx + dz * dz) <= 1.0 && n.id != excludeNodeId) {
            existingSubId = n.id;
            nodes[n.id] = n.copyWith(
              support: NodeSupport.pole,
              type: n.type == NodeType.corner ? NodeType.corner : NodeType.pole,
            );
            break;
          }
        }

        final subNodeId = existingSubId ?? () {
          final id = NodeId('n_sub_${tag}_${subX.toInt()}_${subZ.toInt()}');
          nodes[id] = MandapNode(
            id: id,
            x: subX,
            z: subZ,
            elevation: effectiveElevation,
            height: effectiveElevation,
            type: NodeType.pole,
            support: NodeSupport.pole,
            structureId: 'main',
          );
          return id;
        }();

        chain.add(subNodeId);
      }

      chain.add(endNode.id);
      return chain;
    }

    if (!hasNorthSouthAxis || !hasWestEastAxis) {
      // Single interior cross-bar axis (e.g. 20x40 has mid-poles only on West/East).
      // Connect the opposing interior boundary poles directly without duplicating outer walls.
      nodes.removeWhere(
        (id, n) =>
            (n.x - targetX).abs() < 0.1 &&
            (n.z - targetZ).abs() < 0.1 &&
            n.type == NodeType.controlPoint,
      );

      if (hasWestEastAxis) {
        final westZSet = interiorWestPoles.map((n) => double.parse(n.z.toStringAsFixed(1))).toSet();
        final sharedZs = interiorEastPoles
            .map((n) => double.parse(n.z.toStringAsFixed(1)))
            .where((z) => westZSet.contains(z))
            .toList()
          ..sort((a, b) => (a - targetZ).abs().compareTo((b - targetZ).abs()));

        double rawCrossZ = sharedZs.isNotEmpty
            ? sharedZs.first
            : findBestPole(interiorWestPoles, targetZ, false).z;
        if ((rawCrossZ - targetZ).abs() <= 1.5) {
          rawCrossZ = targetZ;
        }

        var westPole = interiorWestPoles.firstWhere(
          (n) => (n.z - rawCrossZ).abs() < 1.5,
          orElse: () => findBestPole(interiorWestPoles, rawCrossZ, false),
        );
        var eastPole = interiorEastPoles.firstWhere(
          (n) => (n.z - rawCrossZ).abs() < 1.5,
          orElse: () => findBestPole(interiorEastPoles, rawCrossZ, false),
        );

        if ((westPole.z - rawCrossZ).abs() <= 1.5) {
          westPole = westPole.copyWith(z: rawCrossZ);
          nodes[westPole.id] = westPole;
        }
        if ((eastPole.z - rawCrossZ).abs() <= 1.5) {
          eastPole = eastPole.copyWith(z: rawCrossZ);
          nodes[eastPole.id] = eastPole;
        }

        final chain = buildSpanChain(
          startNode: westPole,
          endNode: eastPole,
          tag: 'cross_west',
        );
        connectChainNodes(chain, 'cross_west');
      } else {
        final northXSet = interiorNorthPoles.map((n) => double.parse(n.x.toStringAsFixed(1))).toSet();
        final sharedXs = interiorSouthPoles
            .map((n) => double.parse(n.x.toStringAsFixed(1)))
            .where((x) => northXSet.contains(x))
            .toList()
          ..sort((a, b) => (a - targetX).abs().compareTo((b - targetX).abs()));

        double rawCrossX = sharedXs.isNotEmpty
            ? sharedXs.first
            : findBestPole(interiorNorthPoles, targetX, true).x;
        if ((rawCrossX - targetX).abs() <= 1.5) {
          rawCrossX = targetX;
        }

        var northPole = interiorNorthPoles.firstWhere(
          (n) => (n.x - rawCrossX).abs() < 1.5,
          orElse: () => findBestPole(interiorNorthPoles, rawCrossX, true),
        );
        var southPole = interiorSouthPoles.firstWhere(
          (n) => (n.x - rawCrossX).abs() < 1.5,
          orElse: () => findBestPole(interiorSouthPoles, rawCrossX, true),
        );

        if ((northPole.x - rawCrossX).abs() <= 1.5) {
          northPole = northPole.copyWith(x: rawCrossX);
          nodes[northPole.id] = northPole;
        }
        if ((southPole.x - rawCrossX).abs() <= 1.5) {
          southPole = southPole.copyWith(x: rawCrossX);
          nodes[southPole.id] = southPole;
        }

        final chain = buildSpanChain(
          startNode: northPole,
          endNode: southPole,
          tag: 'cross_north',
        );
        connectChainNodes(chain, 'cross_north');
      }

      return MandapLayout(
        nodes: nodes,
        edges: edges,
        zones: currentLayout.zones,
      );
    }

    // Both axes have strictly interior poles: build full 4-way center cross (+).
    // Find shared interior X coordinates on North and South boundary walls
    final northXSet = interiorNorthPoles.map((n) => double.parse(n.x.toStringAsFixed(1))).toSet();
    final sharedXs = interiorSouthPoles
        .map((n) => double.parse(n.x.toStringAsFixed(1)))
        .where((x) => northXSet.contains(x))
        .toList()
      ..sort((a, b) => (a - targetX).abs().compareTo((b - targetX).abs()));

    double rawCrossX = sharedXs.isNotEmpty
        ? sharedXs.first
        : findBestPole(interiorNorthPoles, targetX, true).x;
    if ((rawCrossX - targetX).abs() <= 1.5) {
      rawCrossX = targetX;
    }
    final double crossX = rawCrossX;

    // Find shared interior Z coordinates on West and East boundary walls
    final westZSet = interiorWestPoles.map((n) => double.parse(n.z.toStringAsFixed(1))).toSet();
    final sharedZs = interiorEastPoles
        .map((n) => double.parse(n.z.toStringAsFixed(1)))
        .where((z) => westZSet.contains(z))
        .toList()
      ..sort((a, b) => (a - targetZ).abs().compareTo((b - targetZ).abs()));

    double rawCrossZ = sharedZs.isNotEmpty
        ? sharedZs.first
        : findBestPole(interiorWestPoles, targetZ, false).z;
    if ((rawCrossZ - targetZ).abs() <= 1.5) {
      rawCrossZ = targetZ;
    }
    final double crossZ = rawCrossZ;

    var northPole = interiorNorthPoles.firstWhere(
      (n) => (n.x - crossX).abs() < 1.5,
      orElse: () => findBestPole(interiorNorthPoles, crossX, true),
    );
    var southPole = interiorSouthPoles.firstWhere(
      (n) => (n.x - crossX).abs() < 1.5,
      orElse: () => findBestPole(interiorSouthPoles, crossX, true),
    );
    var westPole = interiorWestPoles.firstWhere(
      (n) => (n.z - crossZ).abs() < 1.5,
      orElse: () => findBestPole(interiorWestPoles, crossZ, false),
    );
    var eastPole = interiorEastPoles.firstWhere(
      (n) => (n.z - crossZ).abs() < 1.5,
      orElse: () => findBestPole(interiorEastPoles, crossZ, false),
    );

    // Precise alignment of perimeter poles to cross axes
    if ((northPole.x - crossX).abs() <= 1.5) {
      northPole = northPole.copyWith(x: crossX);
      nodes[northPole.id] = northPole;
    }
    if ((southPole.x - crossX).abs() <= 1.5) {
      southPole = southPole.copyWith(x: crossX);
      nodes[southPole.id] = southPole;
    }
    if ((westPole.z - crossZ).abs() <= 1.5) {
      westPole = westPole.copyWith(z: crossZ);
      nodes[westPole.id] = westPole;
    }
    if ((eastPole.z - crossZ).abs() <= 1.5) {
      eastPole = eastPole.copyWith(z: crossZ);
      nodes[eastPole.id] = eastPole;
    }

    // Remove any 2D-only un-elevated control point center dot if present
    nodes.removeWhere((id, n) => (n.x - targetX).abs() < 0.1 && (n.z - targetZ).abs() < 0.1 && n.type == NodeType.controlPoint);

    final centerId = NodeId('n_center_${crossX.toInt()}_${crossZ.toInt()}');
    nodes[centerId] = MandapNode(
      id: centerId,
      x: crossX,
      z: crossZ,
      elevation: effectiveElevation,
      height: effectiveElevation,
      type: NodeType.junction,
      support: NodeSupport.pole,
      structureId: 'main',
    );

    // Connect straight arms directly to existing boundary poles on all 4 sides without creating new wall poles
    final armDefinitions = [
      (boundaryId: northPole.id, tag: 'cross_north'),
      (boundaryId: eastPole.id, tag: 'cross_east'),
      (boundaryId: southPole.id, tag: 'cross_south'),
      (boundaryId: westPole.id, tag: 'cross_west'),
    ];

    for (final arm in armDefinitions) {
      final bNode = nodes[arm.boundaryId]!;
      final cNode = nodes[centerId]!;

      final chain = buildSpanChain(
        startNode: bNode,
        endNode: cNode,
        tag: arm.tag,
        excludeNodeId: centerId,
      );
      connectChainNodes(chain, arm.tag);
    }

    return MandapLayout(
      nodes: nodes,
      edges: edges,
      zones: currentLayout.zones,
    );
  }

  @override
  MandapLayout undo(MandapLayout currentLayout) {
    return _previousLayout ?? currentLayout;
  }

  static List<({double x, double z})> _computeArmPoleLocations({
    required MandapNode bNode,
    required MandapNode cNode,
    required Map<NodeId, MandapNode> allNodes,
    required double preferredSpacing,
  }) {
    final double totalDist = math.sqrt(
      math.pow(cNode.x - bNode.x, 2) + math.pow(cNode.z - bNode.z, 2),
    );

    if (totalDist <= 40.0 + 0.5) {
      return const [];
    }

    final bool isAlongX = (bNode.z - cNode.z).abs() < 0.2;
    final bool isAlongZ = (bNode.x - cNode.x).abs() < 0.2;

    if (isAlongX) {
      final double minX = math.min(bNode.x, cNode.x);
      final double maxX = math.max(bNode.x, cNode.x);
      final bool goingPositive = cNode.x > bNode.x;

      final existingXs = allNodes.values
          .where((n) =>
              (n.support == NodeSupport.pole || n.type == NodeType.pole || n.type == NodeType.corner) &&
              !n.isControlPoint &&
              n.x > minX + 0.5 &&
              n.x < maxX - 0.5)
          .map((n) => double.parse(n.x.toStringAsFixed(1)))
          .toSet()
          .toList()
        ..sort();

      if (existingXs.isNotEmpty) {
        final selectedXs = <double>[];
        double prevX = bNode.x;
        final sortedXs = goingPositive ? existingXs : existingXs.reversed.toList();

        for (final candX in sortedXs) {
          final distFromPrev = (candX - prevX).abs();
          final distToEnd = (cNode.x - candX).abs();
          if (distFromPrev >= 15.0 && distFromPrev <= 40.0 + 0.5) {
            selectedXs.add(candX);
            prevX = candX;
            if (distToEnd <= 40.0 + 0.5) {
              break;
            }
          }
        }

        final finalSpan = (cNode.x - prevX).abs();
        if (finalSpan <= 40.0 + 0.5 && selectedXs.isNotEmpty) {
          return selectedXs.map((x) => (x: x, z: bNode.z)).toList();
        }
      }

      final gridPoints = <double>[];
      double curr = bNode.x;
      while (true) {
        final remaining = (cNode.x - curr).abs();
        if (remaining <= 40.0 + 0.5) break;
        final step = 40.0;
        curr += goingPositive ? step : -step;
        if ((cNode.x - curr).abs() <= 0.5) break;
        gridPoints.add(curr);
      }
      return gridPoints.map((x) => (x: x, z: bNode.z)).toList();
    }

    if (isAlongZ) {
      final double minZ = math.min(bNode.z, cNode.z);
      final double maxZ = math.max(bNode.z, cNode.z);
      final bool goingPositive = cNode.z > bNode.z;

      final existingZs = allNodes.values
          .where((n) =>
              (n.support == NodeSupport.pole || n.type == NodeType.pole || n.type == NodeType.corner) &&
              !n.isControlPoint &&
              n.z > minZ + 0.5 &&
              n.z < maxZ - 0.5)
          .map((n) => double.parse(n.z.toStringAsFixed(1)))
          .toSet()
          .toList()
        ..sort();

      if (existingZs.isNotEmpty) {
        final selectedZs = <double>[];
        double prevZ = bNode.z;
        final sortedZs = goingPositive ? existingZs : existingZs.reversed.toList();

        for (final candZ in sortedZs) {
          final distFromPrev = (candZ - prevZ).abs();
          final distToEnd = (cNode.z - candZ).abs();
          if (distFromPrev >= 15.0 && distFromPrev <= 40.0 + 0.5) {
            selectedZs.add(candZ);
            prevZ = candZ;
            if (distToEnd <= 40.0 + 0.5) {
              break;
            }
          }
        }

        final finalSpan = (cNode.z - prevZ).abs();
        if (finalSpan <= 40.0 + 0.5 && selectedZs.isNotEmpty) {
          return selectedZs.map((z) => (x: bNode.x, z: z)).toList();
        }
      }

      final gridPoints = <double>[];
      double curr = bNode.z;
      while (true) {
        final remaining = (cNode.z - curr).abs();
        if (remaining <= 40.0 + 0.5) break;
        final step = 40.0;
        curr += goingPositive ? step : -step;
        if ((cNode.z - curr).abs() <= 0.5) break;
        gridPoints.add(curr);
      }
      return gridPoints.map((z) => (x: bNode.x, z: z)).toList();
    }

    // Non-orthogonal arm
    final points = <({double x, double z})>[];
    double currentDist = 40.0;
    while (totalDist - currentDist > 40.0 + 0.5) {
      final frac = currentDist / totalDist;
      points.add((
        x: bNode.x + (cNode.x - bNode.x) * frac,
        z: bNode.z + (cNode.z - bNode.z) * frac,
      ));
      currentDist += 40.0;
    }
    return points;
  }
}