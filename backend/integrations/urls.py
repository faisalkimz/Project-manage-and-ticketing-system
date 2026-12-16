from rest_framework.routers import DefaultRouter

from .views import ImportJobViewSet, RepositoryConnectionViewSet

router = DefaultRouter()
router.register(r'repositories', RepositoryConnectionViewSet, basename='repository-connection')
router.register(r'imports', ImportJobViewSet, basename='import-job')

urlpatterns = router.urls
