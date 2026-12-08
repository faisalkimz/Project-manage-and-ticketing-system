from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import TicketViewSet, TicketQueueViewSet, TicketCategoryViewSet

router = DefaultRouter()
router.register(r'tickets', TicketViewSet)
router.register(r'queues', TicketQueueViewSet)
router.register(r'categories', TicketCategoryViewSet)

urlpatterns = [
    path('', include(router.urls)),
]
