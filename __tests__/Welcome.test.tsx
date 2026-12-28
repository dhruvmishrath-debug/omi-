import React from 'react';
import { AccessibilityInfo, Animated } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import Welcome from '../companion/expo/WelcomeAnimation';

afterEach(() => jest.restoreAllMocks());
test.each([true, false])(
  'launch is nonblocking and honors reduced motion %s',
  async reduced => {
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(reduced);
    let end: ((result: { finished: boolean }) => void) | undefined;
    const sequence = jest.spyOn(Animated, 'sequence').mockReturnValue({
      start(cb) {
        end = cb;
      },
      stop: jest.fn(),
      reset: jest.fn(),
    });
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(<Welcome />);
    });
    if (reduced) {
      expect(sequence).not.toHaveBeenCalled();
    } else {
      expect(
        view.root.findAllByProps({ testID: 'omi-welcome' })[0].props
          .pointerEvents,
      ).toBe('none');
      await act(async () => end?.({ finished: true }));
    }
    expect(view.toJSON()).toBeNull();
    await act(async () => view.unmount());
  },
);
