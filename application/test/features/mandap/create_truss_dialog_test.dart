import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mandap/features/mandap/presentation/wizard/create_truss_dialog.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  testWidgets('CreateTrussDialog enables text keyboard and quick / button for Plot Size without changing other inputs', (tester) async {
    TrussConfigurationParams? captured;

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => ElevatedButton(
              onPressed: () async {
                captured = await CreateTrussDialog.show(context);
              },
              child: const Text('Open'),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();

    final textFields = find.byType(TextField);
    expect(textFields, findsNWidgets(2));

    final plotFieldWidget = tester.widget<TextField>(textFields.at(0));
    final calcFieldWidget = tester.widget<TextField>(textFields.at(1));

    expect(plotFieldWidget.keyboardType, equals(TextInputType.text));
    expect(calcFieldWidget.keyboardType, equals(const TextInputType.numberWithOptions(decimal: true)));

    final slashButton = find.byTooltip('Insert /');
    expect(slashButton, findsOneWidget);

    await tester.tap(textFields.at(0));
    await tester.pump();
    await tester.enterText(textFields.at(0), '80');
    await tester.pump();

    await tester.tap(slashButton);
    await tester.pump();
    expect(plotFieldWidget.controller?.text, equals('80 / '));
    expect(plotFieldWidget.controller?.selection, equals(const TextSelection.collapsed(offset: 5)));

    await tester.enterText(textFields.at(0), '80 / 60');
    await tester.pump();

    await tester.tap(find.text('GENERATE TRUSS'));
    await tester.pumpAndSettle();

    expect(captured, isNotNull);
    expect(captured!.plotWidth, equals(80.0));
    expect(captured!.plotLength, equals(60.0));
    expect(captured!.trussSize, equals(30.0));
    expect(captured!.calculationUnitSize, equals(10.0));
  });
}
