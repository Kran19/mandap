import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vector_math/vector_math_64.dart' as v64;
import 'package:mandap/features/mandap/application/commands/create_center_cross_command.dart';
import 'package:mandap/features/mandap/application/editor_mode.dart';
import 'package:mandap/features/mandap/application/mandap_editor_controller.dart';
import 'package:mandap/features/mandap/domain/entities/mandap_node.dart';
import 'package:mandap/features/mandap/domain/generators/base_truss_architecture_generator.dart';
import 'package:mandap/features/mandap/presentation/widgets/mandap_summary_dialog.dart';

void main() {
  group('20x40 Center Cross & Summary Regression Tests', () {
    testWidgets(
      '20x40 with 20ft truss + Center Cross produces 14 Truss (140 ft), 6 Poles, 2 bays (20x20), and no grey/duplicate East wall',
      (tester) async {
        final controller = MandapEditorController(
          initialWidth: 20.0,
          initialDepth: 40.0,
          initialTrussSize: 20.0,
          initialCalculationUnitSize: 10.0,
          initialPoleHeight: 20.0,
        );

        expect(controller.layout.edges.length, equals(6));
        expect(controller.totalLinearTrussFt, closeTo(120.0, 0.01));

        controller.toggleCenterCross();

        // Exactly 7 edges (6 perimeter + 1 horizontal center bar) = 140 ft -> 14 x 10ft trusses
        expect(controller.layout.edges.length, equals(7));
        expect(controller.totalLinearTrussFt, closeTo(140.0, 0.01));
        expect(controller.trussBomSummary.upperTotalFeet, closeTo(140.0, 0.01));
        expect(controller.hasCenterCross, isTrue);

        // Required BOM: 14 x 10ft Truss
        final piece10 = controller.result.requiredTrussBySize.entries.singleWhere(
          (e) => (e.key.length.feet - 10.0).abs() < 0.01,
        );
        expect(piece10.value, equals(14));

        // Support poles: 4 corners + 2 mid poles = 6 poles
        expect(controller.result.totalPoleCount, equals(6));
        expect(controller.result.cornerPoleCount, equals(4));

        // No center control node overlaps the East mid pole (20, 20)
        expect(
          controller.layout.nodes.values.any(
            (n) => (n.id.value.contains('center') || n.type == NodeType.controlPoint) &&
                (n.x - 20.0).abs() < 0.1,
          ),
          isFalse,
        );

        // Two clean 20x20 ft bays detected
        expect(controller.bays.length, equals(2));
        for (final bay in controller.bays) {
          expect(bay.widthFt, closeTo(20.0, 0.01));
          expect(bay.lengthFt, closeTo(20.0, 0.01));
        }

        // Design Complete modal shows 14 Truss / 140 ft Total Span
        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: MandapSummaryDialog(controller: controller),
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('14 Truss'), findsNWidgets(2));
        expect(find.text('140 ft Total Span'), findsOneWidget);
        expect(find.text('140 ft total length'), findsOneWidget);
        expect(find.text('6 Poles'), findsOneWidget);
        expect(find.text('4 Corner + 2 Mid'), findsOneWidget);

        // Undo cleanly restores 120 ft perimeter
        controller.undo();
        expect(controller.layout.edges.length, equals(6));
        expect(controller.totalLinearTrussFt, closeTo(120.0, 0.01));
      },
    );

    test('20x40 with 30ft truss + Center Cross produces 140 ft (14 Truss) and zero duplicate East wall', () {
      final controller = MandapEditorController(
        initialWidth: 20.0,
        initialDepth: 40.0,
        initialTrussSize: 30.0,
        initialCalculationUnitSize: 10.0,
        initialPoleHeight: 20.0,
      );

      controller.toggleCenterCross();

      expect(controller.layout.edges.length, equals(7));
      expect(controller.totalLinearTrussFt, closeTo(140.0, 0.01));
      expect(controller.result.totalPoleCount, equals(6));

      final piece10 = controller.result.requiredTrussBySize.entries.singleWhere(
        (e) => (e.key.length.feet - 10.0).abs() < 0.01,
      );
      expect(piece10.value, equals(14));
    });

    test('40x20 with 20ft truss + Center Cross produces 140 ft (14 Truss) and zero duplicate South wall', () {
      final controller = MandapEditorController(
        initialWidth: 40.0,
        initialDepth: 20.0,
        initialTrussSize: 20.0,
        initialCalculationUnitSize: 10.0,
        initialPoleHeight: 20.0,
      );

      controller.toggleCenterCross();

      expect(controller.layout.edges.length, equals(7));
      expect(controller.totalLinearTrussFt, closeTo(140.0, 0.01));
      expect(controller.result.totalPoleCount, equals(6));
      expect(controller.bays.length, equals(2));
    });

    test('Single-bay 30x30 (corners only) does not add overlapping outer perimeter edges', () {
      final initial = BaseTrussArchitectureGenerator.generate(
        const BaseTrussGenerationParams(
          plotWidth: 30.0,
          plotDepth: 30.0,
          preferredPoleSpacing: 30.0,
        ),
      );
      final cmd = CreateCenterCrossCommand(
        plotWidth: 30.0,
        plotDepth: 30.0,
        elevation: 20.0,
        preferredPoleSpacing: 30.0,
      );
      final updated = cmd.execute(initial);
      expect(updated.edges.length, equals(4));
    });

    test('Pencil tool does not create duplicate coincident edges or zero-length edges', () {
      final controller = MandapEditorController(
        initialWidth: 20.0,
        initialDepth: 40.0,
        initialTrussSize: 20.0,
        initialCalculationUnitSize: 10.0,
      );

      controller.toggleCenterCross();
      expect(controller.layout.edges.length, equals(7));
      expect(controller.totalLinearTrussFt, closeTo(140.0, 0.01));

      // Attempt to re-draw the exact existing cross edge using free-point Pencil drag (targetEndNodeId == null)
      controller.setMode(EditorMode.addEdge);
      controller.setPenStartPoint(v64.Vector3(0.0, 20.0, 20.0));
      controller.createTrussMember(
        targetEndPoint: v64.Vector3(20.0, 20.0, 20.0),
      );

      // Still 7 edges / 140 ft (no duplicate!)
      expect(controller.layout.edges.length, equals(7));
      expect(controller.totalLinearTrussFt, closeTo(140.0, 0.01));

      // Attempt zero-length self-loop with Pencil & direct node-to-same-node call
      controller.setMode(EditorMode.addEdge);
      controller.setPenStartPoint(v64.Vector3(0.0, 20.0, 20.0));
      controller.createTrussMember(
        targetEndPoint: v64.Vector3(0.0, 20.0, 20.0),
        requestedLength: 0.0,
      );
      final anyNodeId = controller.layout.nodes.keys.first;
      controller.createTrussMember(
        startNodeId: anyNodeId,
        endNodeId: anyNodeId,
      );
      expect(controller.layout.edges.length, equals(7));
      expect(controller.totalLinearTrussFt, closeTo(140.0, 0.01));
    });
  });
}
