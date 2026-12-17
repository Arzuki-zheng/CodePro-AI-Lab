import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import HomeView from '@/views/HomeView.vue'
import { getProject, isProjectId } from '@/config/projects'
import { releaseProjectResources } from '@/services/projectSession'

export const PROJECT_TABS = [
  { name: 'intro', label: '專題介紹', icon: 'book' },
  { name: 'model', label: '模型測試', icon: 'flask' },
  { name: 'demo', label: '實際 DEMO', icon: 'play' },
  { name: 'slides', label: 'PPT 展示', icon: 'slides' },
] as const

export type ProjectTabName = (typeof PROJECT_TABS)[number]['name']

export const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: HomeView, meta: { title: '首頁' } },
  {
    path: '/p/:projectId',
    component: () => import('@/layouts/ProjectLayout.vue'),
    beforeEnter: (to) => (isProjectId(to.params.projectId) ? true : { name: 'notfound', params: { pathMatch: to.path.split('/').slice(1) } }),
    children: [
      { path: '', name: 'project', redirect: (to) => ({ name: 'intro', params: to.params }) },
      { path: 'intro', name: 'intro', component: () => import('@/views/ProjectIntroView.vue'), meta: { title: '專題介紹' } },
      { path: 'model', name: 'model', component: () => import('@/views/ModelTestView.vue'), meta: { title: '模型測試' } },
      { path: 'demo', name: 'demo', component: () => import('@/views/DemoView.vue'), meta: { title: '實際 DEMO' } },
      { path: 'slides', name: 'slides', component: () => import('@/views/PresentationView.vue'), meta: { title: 'PPT 展示' } },
    ],
  },
  { path: '/:pathMatch(.*)*', name: 'notfound', component: () => import('@/views/NotFoundView.vue'), meta: { title: '找不到頁面' } },
]

export function createAppRouter() {
  const router = createRouter({
    history: createWebHashHistory(),
    routes,
    scrollBehavior: () => ({ top: 0 }),
  })

  router.afterEach((to) => {
    const projectId = typeof to.params.projectId === 'string' ? to.params.projectId : null
    if (projectId && isProjectId(projectId)) void releaseProjectResources(projectId)
    const project = getProject(projectId)
    const page = (to.meta.title as string | undefined) ?? ''
    document.title = project ? `${project.shortTitle}｜${page}｜CodePro AI Lab` : `CodePro AI Lab｜${page}`
  })

  return router
}
