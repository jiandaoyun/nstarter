import * as Constants from './constants.js';

import * as ArrayUtils from './utils/array.utils.js';
import * as CommonUtils from './utils/common.utils.js';
import * as FileUtils from './utils/file.utils.js';
import * as EncodeUtils from './utils/encode.utils.js';
import * as HashUtils from './utils/hash.utils.js';
import * as NumberUtils from './utils/number.utils.js';
import * as StringUtils from './utils/string.utils.js';
import * as ObjectUtils from './utils/object.utils.js';

const NsUtils = {
    ...ArrayUtils,
    ...Constants,
    ...CommonUtils,
    ...FileUtils,
    ...EncodeUtils,
    ...HashUtils,
    ...NumberUtils,
    ...StringUtils,
    ...ObjectUtils
};

/**
 * 保持 import { isNil } from 'nstarter-utils' 的方式导入
 */
export * from './constants.js';
export * from './utils/array.utils.js';
export * from './utils/common.utils.js';
export * from './utils/file.utils.js';
export * from './utils/encode.utils.js';
export * from './utils/hash.utils.js';
export * from './utils/number.utils.js';
export * from './utils/string.utils.js';
export * from './utils/object.utils.js';

/**
 * 保持 import NsUtils from 'nstarter-utils' 的方式导入
 */
// eslint-disable-next-line import-x/no-default-export
export default NsUtils;
