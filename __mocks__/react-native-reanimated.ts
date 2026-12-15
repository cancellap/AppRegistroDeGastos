import { View } from 'react-native';

class Keyframe {
  constructor(_definition: unknown) {}

  duration() {
    return this;
  }

  withCallback() {
    return this;
  }
}

const Animated = { View };

export default Animated;
export { Keyframe };
export const Easing = { elastic: () => 0 };
