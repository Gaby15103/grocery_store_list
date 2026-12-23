import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    FlatList,
    StyleSheet,
    Modal,
    Pressable,
    Dimensions,
} from 'react-native';

interface CustomDropdownProps<T> {
    data: T[];
    defaultValue?: T | null;
    placeholder?: string;
    onSelect: (item: T) => void;
    getLabel: (item: T) => string;
    getValue: (item: T) => string | number;
    renderCustomItem?: (item: T) => React.ReactNode;
    colors: {
        text: string;
        subtext: string;
        border: string;
        background: string;
        card: string;
        primary: string;
        inputBg: string;
        inputBorder: string;
    };
}

interface AnchorRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

function CustomDropdown<T>({
                               data,
                               defaultValue = null,
                               placeholder = 'Select an option',
                               onSelect,
                               getLabel,
                               getValue,
                               renderCustomItem,
                               colors,
                           }: CustomDropdownProps<T>) {
    const triggerRef = useRef<View>(null);
    const [isOpen, setIsOpen] = useState(false);
    const [selectedItem, setSelectedItem] = useState<T | null>(defaultValue);
    const [anchor, setAnchor] = useState<AnchorRect | null>(null);

    useEffect(() => {
        setSelectedItem(defaultValue ?? null);
    }, [defaultValue]);

    const openDropdown = () => {
        triggerRef.current?.measureInWindow((x, y, width, height) => {
            setAnchor({ x, y, width, height });
            setIsOpen(true);
        });
    };

    const handleSelect = (item: T) => {
        setSelectedItem(item);
        setIsOpen(false);
        onSelect(item);
    };

    const windowHeight = Dimensions.get('window').height;
    const maxMenuHeight = 320;
    const gap = 4;
    const spaceBelow = anchor ? windowHeight - (anchor.y + anchor.height) - gap - 12 : maxMenuHeight;
    const spaceAbove = anchor ? anchor.y - gap - 12 : maxMenuHeight;
    const openAbove = anchor ? spaceBelow < 150 && spaceAbove > spaceBelow : false;

    const menuPositionStyle = anchor
        ? {
            position: 'absolute' as const,
            left: anchor.x,
            width: anchor.width,
            maxHeight: Math.min(maxMenuHeight, Math.max(120, openAbove ? spaceAbove : spaceBelow)),
            ...(openAbove
                ? { bottom: windowHeight - anchor.y + gap }
                : { top: anchor.y + anchor.height + gap }),
        }
        : undefined;

    return (
        <View style={styles.container}>
            <View ref={triggerRef} collapsable={false}>
                <TouchableOpacity
                    style={[
                        styles.triggerButton,
                        { backgroundColor: colors.inputBg, borderColor: colors.border },
                    ]}
                    onPress={openDropdown}
                    activeOpacity={0.7}
                >
                    <Text
                        style={[
                            styles.triggerText,
                            { color: selectedItem ? colors.text : colors.subtext },
                        ]}
                        numberOfLines={1}
                    >
                        {selectedItem ? getLabel(selectedItem) : placeholder}
                    </Text>
                    <Text style={[styles.arrowIcon, { color: colors.subtext }]}>
                        {isOpen ? '▲' : '▼'}
                    </Text>
                </TouchableOpacity>
            </View>

            <Modal
                visible={isOpen && !!anchor}
                transparent
                animationType="fade"
                onRequestClose={() => setIsOpen(false)}
            >
                <Pressable style={styles.backdrop} onPress={() => setIsOpen(false)}>
                    <Pressable
                        style={[
                            styles.menuCard,
                            { backgroundColor: colors.card, borderColor: colors.border },
                            menuPositionStyle,
                        ]}
                        onPress={() => {}}
                    >
                        <FlatList
                            data={data}
                            keyExtractor={(item) => getValue(item).toString()}
                            keyboardShouldPersistTaps="handled"
                            nestedScrollEnabled
                            renderItem={({ item }) => (
                                <TouchableOpacity
                                    style={[styles.optionItem, { borderBottomColor: colors.border }]}
                                    onPress={() => handleSelect(item)}
                                >
                                    {renderCustomItem ? (
                                        renderCustomItem(item)
                                    ) : (
                                        <Text style={[styles.optionText, { color: colors.text }]}>
                                            {getLabel(item)}
                                        </Text>
                                    )}
                                </TouchableOpacity>
                            )}
                        />
                    </Pressable>
                </Pressable>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        width: '100%',
        marginBottom: 10,
    },
    triggerButton: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderWidth: 1,
        borderRadius: 8,
        paddingHorizontal: 16,
        paddingVertical: 12,
    },
    triggerText: {
        fontSize: 16,
        flex: 1,
        marginRight: 8,
    },
    arrowIcon: {
        fontSize: 14,
    },
    backdrop: {
        flex: 1,
        backgroundColor: 'transparent',
    },
    menuCard: {
        borderWidth: 1,
        borderRadius: 12,
        overflow: 'hidden',
        elevation: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.25,
        shadowRadius: 8,
    },
    optionItem: {
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    optionText: {
        fontSize: 16,
    },
});

export default CustomDropdown;