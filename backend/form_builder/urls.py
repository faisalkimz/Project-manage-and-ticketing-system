from django.urls import path, include
from rest_framework.routers import DefaultRouter

from .views import FormViewSet, PublicFormView

router = DefaultRouter()
router.register(r'forms', FormViewSet)

urlpatterns = [
    path('public/<str:token>/', PublicFormView.as_view(), name='public-form'),
    path('', include(router.urls)),
]
