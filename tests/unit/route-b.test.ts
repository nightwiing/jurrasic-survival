import { describe } from 'vitest';
import { suite } from './drive';
describe('every zone is completable', () => suite(11, 20, false));
