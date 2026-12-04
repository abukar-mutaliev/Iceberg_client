import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { useMessageStyles, useMutedIconColor, IMAGE_GRID_WIDTH } from '../messageBubble.styles';

export const SystemMessage = ({text, time}) => {
    const styles = useMessageStyles();
    return (
    <View style={styles.systemMessageContainer}>
        <View style={styles.systemMessageBubble}>
            <Text style={styles.systemMessageText}>{text}</Text>
        </View>
    </View>
    );
};

