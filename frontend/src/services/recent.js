import api from './api';

// Save an item the user opened so the search palette can show it later.
// This is a side record only; a failure must not disturb the page.
export const recordRecent = (itemType, objectId) => {
    if (!objectId) return;
    api.post('/activity/recent/', { item_type: itemType, object_id: objectId })
        .catch(() => {});
};
