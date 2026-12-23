import { describe } from 'vitest';
import { suite } from './drive';
describe('every zone is completable', () => suite(1, 10, false));
