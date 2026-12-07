import React from 'react';
import { useRoute } from '@react-navigation/native';
import { AddProductForm } from '@features/product/addProduct';

export const AddProductScreen = () => {
    const route = useRoute();
    const { onSuccess } = route.params || {};

    return <AddProductForm onSuccess={onSuccess} />;
};

export default AddProductScreen;
