import 'package:accessible_reader/go_to.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('reads percentages', () {
    expect(parseGoTo('50'), (percent: 50.0, seconds: null));
    expect(parseGoTo(' 12.5 % '), (percent: 12.5, seconds: null));
    expect(parseGoTo('7,5 percent'), (percent: 7.5, seconds: null));
    expect(parseGoTo('101'), isNull);
  });

  test('reads times', () {
    expect(parseGoTo('12:30'), (percent: null, seconds: 750.0));
    expect(parseGoTo('1:02:03'), (percent: null, seconds: 3723.0));
    expect(parseGoTo('1:60:00'), isNull);
    expect(parseGoTo('5:75'), isNull);
    expect(parseGoTo('soon'), isNull);
  });

  test('speaks times', () {
    expect(spokenTime(0), '0 seconds');
    expect(spokenTime(61), '1 minute 1 second');
    expect(spokenTime(3725.9), '1 hour 2 minutes 5 seconds');
  });
}
