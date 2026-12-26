// The choice of the phone's voice: only in a book with both text and narration.
import 'package:ableread/models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  /// A book whose modes the engine gives as [sources]: text, audio, textAudio ('none' when it has not got it).
  OpenedBook book(List<String> sources) => OpenedBook.fromJson({
        'publication': {
          'format': 'daisy202',
          'metadata': {'title': 'Book', 'authors': <String>[]},
          'readingOrder': <Object>[],
          'narration': <Object>[],
          'toc': <Object>[],
          'pageList': <Object>[],
        },
        'modes': [
          for (final (i, mode) in ['text', 'audio', 'textAudio'].indexed) {'mode': mode, 'available': sources[i] != 'none', 'audioSource': sources[i]},
        ],
        'defaultMode': 'text',
        'clipStarts': <num>[],
        'duration': 0,
        'sectionStarts': <num>[],
      });

  test('Only a book with text and narration can be read by the phone\'s voice instead', () {
    expect(book(['tts', 'none', 'recorded']).narratedMode, ReadingMode.textAudio);
    expect(book(['tts', 'recorded', 'none']).narratedMode, ReadingMode.audio, reason: 'narration not linked to the text');
    expect(book(['tts', 'none', 'none']).narratedMode, isNull, reason: 'text only');
    expect(book(['none', 'recorded', 'none']).narratedMode, isNull, reason: 'audio only');
    expect(book(['none', 'none', 'recorded']).narratedMode, isNull, reason: 'narrated braille');
  });
}
