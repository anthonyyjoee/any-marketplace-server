import { idParams } from '@/lib/id-params';
import { bearerAuth, dataResponse, errorResponses, registry } from '@/openapi/registry';

import { adminProductResponse } from './products.schemas';

const security = [{ [bearerAuth.name]: [] }];
const tags = ['Admin'];
const path = '/api/v1/admin/products/{id}';

registry.registerPath({
  method: 'post',
  path: `${path}/archive`,
  tags,
  summary: 'Archive a product',
  description:
    'Hides it from the store and from the product list unless `status=archived` is asked for. ' +
    'Setting its status to draft or active (`PATCH`) brings it back.',
  security,
  request: { params: idParams },
  responses: {
    200: dataResponse('The archived product', adminProductResponse),
    ...errorResponses(400, 401, 403, 404),
  },
});

registry.registerPath({
  method: 'post',
  path: `${path}/duplicate`,
  tags,
  summary: 'Duplicate a product',
  description:
    'A draft copy with its options, variants and images: names end in "(salinan)" and ' +
    '"(copy)", slugs and SKUs get a copy suffix, and stock starts at 0. Files and license keys ' +
    'stay with the original.',
  security,
  request: { params: idParams },
  responses: {
    201: dataResponse('The copy', adminProductResponse),
    ...errorResponses(400, 401, 403, 404, 409),
  },
});
