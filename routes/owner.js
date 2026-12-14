import { Router } from 'express';
const router = Router();
for (const section of ['products', 'options', 'settings']) {
  router.get('/' + section, (req, res) => res.render('notice', {
    title: 'Manage ' + section, message: 'Owner editing tools are under development.'
  }));
}
export default router;
